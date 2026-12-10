global _start

%define THERMAL_PORT     300h
%define ADC_PORT         301h
%define ADC_CONTROL_PORT 302h
%define DAC_CONTROL_PORT 303h
%define ADC_START_MASK   0000000000000100b
%define ADC_READY_MASK   0000010000000000b
%define ADC_VALUE_MASK   0000001111111111b
%define ADC_CHANNEL_COUNT 4
%define DAC_START_MASK   0000010000000000b

%define VIBRATION_LAMP_1 0001000000000000b
%define VIBRATION_LAMP_2 0010000000000000b
%define VIBRATION_LAMP_3 0100000000000000b
%define VIBRATION_LAMP_4 1000000000000000b
%define SOUND_ENABLE_MASK 0000100000000000b

%define DAC_CODE_LOW    1E6h
%define DAC_CODE_MEDIUM 2CDh
%define DAC_CODE_HIGH   3B3h
%define DAC_CODE_MAX    3FFh

section .data
; Each row contains a sensor mask and the corresponding lamp mask.
thermal_lamp_masks:
        dw 0000011000000011b, 0000000000001000b ; LT1
        dw 0000000000111100b, 0000000000010000b ; LT2
        dw 0000011100110000b, 0000000000100000b ; LT3
        dw 0000010011111000b, 0000000001000000b ; LT4
        dw 0000010111000001b, 0000000010000000b ; LT5
THERMAL_LAMP_COUNT equ ($ - thermal_lamp_masks) / 4

; Each row contains the lower and upper thresholds and both lamp masks.
vibration_lamp_ranges:
        dw 0BAh, 1A3h, VIBRATION_LAMP_1, VIBRATION_LAMP_2
        dw 174h, 2F2h, VIBRATION_LAMP_3, VIBRATION_LAMP_4

section .bss
adc_samples: resw ADC_CHANNEL_COUNT             ; One sample per ADC channel

section .text
delay250us:                                     ; Delay subroutine
        push ecx                                ; Save ECX
        mov ecx, 35289                          ; Set the loop count
.wait:                                          ; Delay loop
        loop .wait                              ; Decrement ECX and loop if nonzero
        times 4 nop                             ; Add four NOPs for timing
        pop ecx                                 ; Restore ECX
        ret                                     ; Return to the caller

section .text
_start:                                         ; Program entry point
        xor ax, ax                              ; Clear the output word
        mov dx, ADC_CONTROL_PORT                ; Select the ADC control port
        call port_out                           ; Clear the ADC and thermal outputs
        mov dx, DAC_CONTROL_PORT                ; Select the DAC control port
        call port_out                           ; Clear the DAC and alarm outputs

.poll_cycle:
        mov dx, THERMAL_PORT                    ; Select the thermal sensor port
        call port_in                            ; Read the sensor word into AX

        xor bx, bx                              ; Start with all lamps off
        mov esi, thermal_lamp_masks             ; Point to the first mask pair
        mov ecx, THERMAL_LAMP_COUNT             ; Set the number of lamps
.next_thermal_lamp:
        mov dx, ax                              ; Copy the sensor word
        and dx, word [esi]                      ; Keep only the sensors for this lamp
        cmp dx, word [esi]                      ; Check if all selected sensors are active
        jne .advance_thermal_lamp               ; Skip the lamp if any sensor is inactive
        or bx, word [esi + 2]                   ; Set the lamp bit
.advance_thermal_lamp:
        add esi, 4                              ; Move to the next mask pair
        loop .next_thermal_lamp                 ; Check the remaining lamps

        xor esi, esi                            ; Start with channel 0
.next_adc_channel:
        mov ax, bx                              ; Put the lamp word in AX
        or ax, si                               ; Add the channel number
        mov dx, ADC_CONTROL_PORT                ; Select the ADC control port
        call port_out                           ; Select the channel and update the lamps

        call delay250us                         ; Wait for the multiplexer to settle
        or ax, ADC_START_MASK                   ; Set the ADC start bit
        call port_out                           ; Write the rising edge
        and ax, ~ADC_START_MASK                 ; Clear the ADC start bit
        call port_out                           ; Write the falling edge

        mov dx, ADC_PORT                        ; Select the ADC input port
.wait_adc:
        call port_in                            ; Read the ADC status and sample
        test ax, ADC_READY_MASK                 ; Check the ready bit
        jz .wait_adc                            ; Wait until conversion is complete

        and ax, ADC_VALUE_MASK                  ; Keep the 10-bit sample
        mov word [adc_samples + esi * 2], ax    ; Store the current channel sample

        inc esi                                 ; Advance to the next channel
        cmp esi, ADC_CHANNEL_COUNT              ; Check if all channels were read
        jb .next_adc_channel                    ; Read the remaining channels

        xor bx, bx                              ; Start with all vibration lamps off
        xor esi, esi                            ; Start with the first sample
.next_vibration_sample:
        mov ax, word [adc_samples + esi * 2]
        mov edi, esi                            ; Copy the channel index
        shr edi, 1                              ; Get the group index
        cmp ax, word [vibration_lamp_ranges + edi * 8]
        jb .advance_vibration_sample            ; Skip samples below the lower threshold
        cmp ax, word [vibration_lamp_ranges + edi * 8 + 2]
        ja .high_vibration                      ; Select the high-range lamp
        or bx, word [vibration_lamp_ranges + edi * 8 + 4]
        jmp .advance_vibration_sample
.high_vibration:
        or bx, word [vibration_lamp_ranges + edi * 8 + 6]
.advance_vibration_sample:
        inc esi                                 ; Advance to the next sample
        cmp esi, ADC_CHANNEL_COUNT              ; Check if all samples were processed
        jb .next_vibration_sample

        mov ax, bx                              ; Put the vibration lamp word in AX
        test ax, ax                             ; Check whether any lamp is on
        jz .dac_word_ready                      ; Keep the DAC and sound bits clear

        mov dx, DAC_CODE_MAX                    ; Use the maximum for both groups
        test ax, VIBRATION_LAMP_1 | VIBRATION_LAMP_2
        jz .single_vibration_group
        test ax, VIBRATION_LAMP_3 | VIBRATION_LAMP_4
        jnz .set_sound_output
.single_vibration_group:
        mov dx, DAC_CODE_HIGH                   ; Check for the highest active range
        test ax, VIBRATION_LAMP_4
        jnz .set_sound_output
        mov dx, DAC_CODE_MEDIUM
        test ax, VIBRATION_LAMP_2 | VIBRATION_LAMP_3
        jnz .set_sound_output
        mov dx, DAC_CODE_LOW
.set_sound_output:
        or ax, dx                               ; Add the DAC code
        or ax, SOUND_ENABLE_MASK                ; Enable the sound output
.dac_word_ready:
        mov dx, DAC_CONTROL_PORT                ; Select the DAC control port
        call port_out                           ; Write the DAC and alarm word

        or ax, DAC_START_MASK                   ; Set the DAC start bit
        call port_out                           ; Write the rising edge
        and ax, ~DAC_START_MASK                 ; Clear the DAC start bit
        call port_out                           ; Write the falling edge

        jmp .poll_cycle                         ; Start the next polling cycle

; DX = port address, AX = port value (little-endian words).
port_out:                                       ; Write a simulated port record
        pushad                                  ; Save the registers
        push ax                                 ; Put the value after the address
        push dx                                 ; Put the address first
        mov eax, 4                              ; Select the write system call
        mov ebx, 1                              ; Select stdout
        mov ecx, esp                            ; Point to the record
        mov edx, 4                              ; Set the record size in bytes
        int 80h                                 ; Write the record
        add esp, 4                              ; Drop the record from the stack
        popad                                   ; Restore the registers
        ret                                     ; Return to the caller

; DX = port address. Returns the next little-endian word in AX.
port_in:                                        ; Read a simulated port value
        push ebx                                ; Save EBX
        push ecx                                ; Save ECX
        push edx                                ; Save the port address
        xor ax, ax                              ; Clear the input word
        push ax                                 ; Put the input buffer on the stack
        mov eax, 3                              ; Select the read system call
        mov ebx, 0                              ; Select stdin
        mov ecx, esp                            ; Point to the input buffer
        mov edx, 2                              ; Set the input size in bytes
        int 80h                                 ; Read the input word
        pop ax                                  ; Load the input word
        pop edx                                 ; Restore the port address
        pop ecx                                 ; Restore ECX
        pop ebx                                 ; Restore EBX
        ret                                     ; Return to the caller

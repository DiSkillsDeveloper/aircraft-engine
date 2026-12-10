global _start

%define THERMAL_PORT     300h
%define ADC_CONTROL_PORT 302h
%define DAC_CONTROL_PORT 303h

section .text
delay250us:                             ; Delay subroutine
        push ecx                        ; Save ECX
        mov ecx, 35289                  ; Set the loop count
.wait:                                  ; Delay loop
        loop .wait                      ; Decrement ECX and loop if nonzero
        times 4 nop                     ; Add four NOPs for timing
        pop ecx                         ; Restore ECX
        ret                             ; Return to the caller

section .text
_start:                                 ; Program entry point
        xor ax, ax                      ; Clear the output word
        mov dx, ADC_CONTROL_PORT        ; Select the ADC control port
        call port_out                   ; Clear the ADC and thermal outputs
        mov dx, DAC_CONTROL_PORT        ; Select the DAC control port
        call port_out                   ; Clear the DAC and alarm outputs

        mov dx, THERMAL_PORT            ; Select the thermal sensor port
        call port_in                    ; Read the sensor word into AX

        mov eax, 1                      ; Select the exit system call
        mov ebx, 0                      ; Set the exit status to zero
        int 80h                         ; Invoke the system call

; DX = port address, AX = port value (little-endian words).
port_out:                               ; Write a simulated port record
        pushad                          ; Save the registers
        push ax                         ; Put the value after the address
        push dx                         ; Put the address first
        mov eax, 4                      ; Select the write system call
        mov ebx, 1                      ; Select stdout
        mov ecx, esp                    ; Point to the record
        mov edx, 4                      ; Set the record size in bytes
        int 80h                         ; Write the record
        add esp, 4                      ; Drop the record from the stack
        popad                           ; Restore the registers
        ret                             ; Return to the caller

; DX = port address. Returns the next little-endian word in AX.
port_in:                                ; Read a simulated port value
        push ebx                        ; Save EBX
        push ecx                        ; Save ECX
        push edx                        ; Save the port address
        xor ax, ax                      ; Clear the input word
        push ax                         ; Put the input buffer on the stack
        mov eax, 3                      ; Select the read system call
        mov ebx, 0                      ; Select stdin
        mov ecx, esp                    ; Point to the input buffer
        mov edx, 2                      ; Set the input size in bytes
        int 80h                         ; Read the input word
        pop ax                          ; Load the input word
        pop edx                         ; Restore the port address
        pop ecx                         ; Restore ECX
        pop ebx                         ; Restore EBX
        ret                             ; Return to the caller

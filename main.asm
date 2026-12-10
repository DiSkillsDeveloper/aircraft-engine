global _start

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

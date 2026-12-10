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

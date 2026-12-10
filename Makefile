main: main.o
	ld -m elf_i386 $< -o $@

%.o: %.asm
	nasm -f elf -g $< -o $@

.PHONY: clean
clean:
	rm -f main main.o

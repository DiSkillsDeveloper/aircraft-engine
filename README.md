# Aircraft Engine Monitoring and Control System

[![Open the simulator on GitHub Pages](https://img.shields.io/badge/Demo-GitHub%20Pages-0969DA?style=flat-square&logo=github&logoColor=white)](https://diskillsdeveloper.github.io/aircraft-engine/)
[![OpenAI Codex](https://img.shields.io/badge/AI-OpenAI%20Codex-412991?style=flat-square)](https://openai.com/codex/)
![Vibe Coding](https://img.shields.io/badge/Vibe%20Coding-7C3AED?style=flat-square)
[![GPL 3.0](https://img.shields.io/badge/License-GPL%203.0-2E7D32?style=flat-square)](LICENSE)

[![NASM, i386](https://img.shields.io/badge/NASM-i386-174F78?style=flat-square)](main.asm)
![HTML5](https://img.shields.io/badge/HTML5-B93819?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-563D7C?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)

[Русская версия](README.ru.md)

A real-time system for monitoring overheating and vibration in an aircraft
engine casing. The project includes a NASM control program and an interactive
browser simulator. The control program polls the sensors and drives nine
indicator lamps and an audible alarm.

The project was developed using vibe coding with OpenAI Codex.

[Project report (PDF, in Russian)](docs/report.pdf)

## Browser simulator

To run the simulator locally, open `simulation/index.html` in a browser.
It uses HTML, CSS, and JavaScript and runs without a server or external
dependencies.

You can change sensor readings manually. **Step** advances the algorithm by
one step, and **Run** starts continuous polling. **Alarm scenario** runs
through the first alert, escalation, partial recovery, and a return to normal.
The interface displays port bits, ADC and DAC codes, the DAC output voltage,
and the state of each lamp.

## Building the control program

The build requires NASM, GNU Make, and the GNU `ld` linker.

```sh
make
```

This produces `main`, an ELF32 executable for i386. Running the program
requires a test bench with an I/O interface and access to the I/O ports, or
an environment that emulates those ports. Use the browser simulator to try
the control logic on a regular computer.

## Sensors and alarms

Each of the 11 digital temperature sensors outputs `1` when the temperature
at its location exceeds the threshold. An overheat lamp turns on when all
sensors in its group have triggered.

| Lamp | Temperature sensors           |
| ---- | ----------------------------- |
| OL1  | TS1, TS2, TS10, TS11          |
| OL2  | TS3, TS4, TS5, TS6            |
| OL3  | TS5, TS6, TS9, TS10, TS11     |
| OL4  | TS4, TS5, TS6, TS7, TS8, TS11 |
| OL5  | TS1, TS7, TS8, TS9, TS11      |

Four analog sensors measure vibration velocity from 0 to 1100 µm/s. Their
0 to 250 mV signals pass through a multiplexer and an amplifier with a gain
of 8 before reaching a shared 10-bit ADC with a 0 to 2 V input range.

A 10-bit DAC drives the audible alarm and has a nominal output range
of 8 to 24 V.

| Vibration sensors | Vibration velocity, µm/s | Lamp | Target alarm voltage, V |
| ----------------- | ------------------------ | ---- | ----------------------- |
| VS1 or VS2        | 200 to 450, inclusive    | VL1  | 15.6                    |
| VS1 or VS2        | Above 450                | VL2  | 19.2                    |
| VS3 or VS4        | 400 to 810, inclusive    | VL3  | 19.2                    |
| VS3 or VS4        | Above 810                | VL4  | 22.8                    |

The program evaluates each reading independently. If two sensors in one group
fall into different alarm ranges, both corresponding lamps turn on and the
higher voltage is selected. If both groups trigger, the program uses the
maximum DAC code `03FFh` for the 24 V target. The audible alarm switch stays
open when there is no vibration alert.

## I/O interface

The I/O interface uses four 16-bit ports. Bit numbering starts at zero.

| Address | Direction | Bit assignments                                                                  |
| ------- | --------- | -------------------------------------------------------------------------------- |
| `300h`  | Input     | Temperature sensors (10...0), reserved (15...11)                                 |
| `301h`  | Input     | ADC code (9...0), ready flag (10), reserved (15...11)                            |
| `302h`  | Output    | Channel select (1...0), ADC start (2), overheat lamps (7...3), reserved (15...8) |
| `303h`  | Output    | DAC code (9...0), DAC start (10), alarm switch (11), vibration lamps (15...12)   |

![Hardware interface block diagram showing the sensors, I/O ports, and alarm outputs](docs/hardware-interface.svg)

## Polling cycle

On startup, the control program turns off the lamps, opens the audible alarm
switch, and clears both converter start signals. It then repeats these steps.

1. Read the temperature sensors and update the overheat lamps.
2. Select each of the four multiplexer channels in turn. Allow a nominal
   250 µs settling delay, start the ADC, wait for the ready flag, and store
   the measurement code.
3. Compare the ADC codes with the thresholds and compute the vibration lamp
   states, the DAC code, and the audible alarm switch state.
4. Write the control word and send the DAC start pulse.

![Flowchart of the temperature and vibration polling cycle and alarm logic](docs/polling-cycle.svg)

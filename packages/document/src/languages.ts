// The languages a program can be written in: which boards take each of them, and a first program that really works.
// The real compiler builds every one of these programs in the tests of @anu/build.
import type { BoardId } from '@anu/contract';
import { mainOf, type MainFile } from './sketch.ts';

export type LanguageId = 'arduino' | 'c' | 'cpp' | 'asm' | 'python' | 'rust';

export interface Language {
  readonly id: LanguageId;
  readonly name: string;
  /** The file such a program begins with. */
  readonly main: MainFile;
  /** One line for somebody who has to choose. */
  readonly about: string;
}

export const LANGUAGES: readonly Language[] = [
  { id: 'arduino', name: 'Arduino C++', main: 'sketch.ino', about: 'The usual way to begin: setup(), loop() and thousands of libraries.' },
  { id: 'python', name: 'MicroPython', main: 'main.py', about: 'Easy to read, and it starts at once: nothing has to be built.' },
  { id: 'cpp', name: 'C++', main: 'main.cpp', about: 'C++ with your own main(). Small and fast, close to the chip.' },
  { id: 'c', name: 'C', main: 'main.c', about: 'Plain C with your own main(), as in most books about chips.' },
  { id: 'asm', name: 'Assembly', main: 'main.S', about: 'One instruction of the chip on each line.' },
  { id: 'rust', name: 'Rust', main: 'main.rs', about: 'A modern language that catches many mistakes before the program runs.' },
];

/** The language of a project, told by the file it begins with. */
export function languageOf(names: Iterable<string>): Language | undefined {
  const main = mainOf(names);
  return LANGUAGES.find((language) => language.main === main);
}

const isAvr = (board: BoardId): boolean => /^[^:]+:avr:/.test(board);
/** The boards Anu can put MicroPython on. */
const takesPython = (board: BoardId): boolean => /^(esp32:esp32|esp8266:esp8266|arduino:mbed_rp2040):/.test(board) || /^rp2040:rp2040:rpipicow?(:|$)/.test(board);

/** Why a language cannot be used for a board, in plain words, or undefined when it can. */
export function whyNot(language: LanguageId, board: BoardId): string | undefined {
  switch (language) {
    case 'python':
      return takesPython(board) ? undefined : isAvr(board) ? 'The chip of this board is too small for MicroPython. It runs on ESP32, ESP8266 and Raspberry Pi Pico boards.' : 'Anu has no MicroPython for this board yet.';
    case 'asm':
      return isAvr(board) ? undefined : 'For now, Anu has assembly only for boards with an AVR chip, such as the Uno, Nano and Mega.';
    case 'rust':
      return 'Not possible yet. Rust needs a compiler of its own, and Anu cannot fetch or run it yet.';
    case 'c':
      // The other packs keep pinMode() and the rest for C++ only (tried with arduino:mbed_rp2040 4.6.0 and esp32:esp32 3.3.12).
      return isAvr(board) ? undefined : 'The pack of this board is made for C++. Choose C++: almost all C code works in it.';
    default:
      return undefined;
  }
}

/**
 * The port and the bit of the board's own light, from the pack's `pins_arduino.h` (arduino:avr 1.8.8). The Mega 1280
 * and 2560 have it on PB7, the boards with an ATmega32U4 on PC7, and all others on PB5.
 */
function lightOf(board: BoardId): { readonly port: string; readonly bit: number } {
  const name = board.split(':')[2];
  if (name === 'mega') return { port: 'B', bit: 7 };
  return name === 'leonardo' || name === 'micro' ? { port: 'C', bit: 7 } : { port: 'B', bit: 5 };
}

const avrC = ({ port, bit }: ReturnType<typeof lightOf>): string => `// Blink in C: the light on the board goes on and off, once a second.
#include <avr/io.h>
#include <util/delay.h>

// The board's own light is on this pin of the chip.
#define LIGHT P${port}${bit}

int main(void) {
  DDR${port} |= (1 << LIGHT);  // the pin gives a voltage

  while (1) {
    PORT${port} ^= (1 << LIGHT);  // on becomes off, off becomes on
    _delay_ms(500);
  }
}
`;

const avrCpp = ({ port, bit }: ReturnType<typeof lightOf>): string => `// Blink in C++: the light on the board goes on and off, once a second.
#include <avr/io.h>
#include <util/delay.h>

// The board's own light, on pin P${port}${bit} of the chip.
class Light {
public:
  Light() { DDR${port} |= mask; }
  void toggle() { PORT${port} ^= mask; }

private:
  static constexpr uint8_t mask = 1 << P${port}${bit};
};

int main() {
  Light light;

  while (true) {
    light.toggle();
    _delay_ms(500);
  }
}
`;

const avrAssembly = ({ port, bit }: ReturnType<typeof lightOf>, ticks: number): string => `; Blink in assembly: the light on the board goes on and off, once a second.
#define __SFR_OFFSET 0
#include <avr/io.h>

; The board's own light is on this pin of the chip.
#define LIGHT ${bit}

; Rounds of the waiting loop below in half a second. One round takes 5 ticks of the clock.
#define TICKS ${ticks}
#define ROUNDS (TICKS / 2 / 5)

.global main
main:
  sbi DDR${port}, LIGHT       ; the pin gives a voltage

again:
  sbi PIN${port}, LIGHT       ; on becomes off, off becomes on
  ldi r18, lo8(ROUNDS)  ; the count needs three registers
  ldi r19, hi8(ROUNDS)
  ldi r20, hlo8(ROUNDS)
wait:
  subi r18, 1
  sbci r19, 0
  sbci r20, 0
  brne wait
  rjmp again
`;

/** `LED_BUILTIN` is not known for the plain ESP32: its light is on GPIO 2 on most boards. */
const arduino = (board: BoardId, title: string, include = ''): string => {
  const plain = !/^esp32:esp32:esp32(:|$)/.test(board);
  const light = plain ? 'LED_BUILTIN' : 'LIGHT';
  return `// ${title}: the light on the board goes on and off, once a second.
${include}${plain ? '' : '\n// On most ESP32 boards the light is on GPIO 2.\n#define LIGHT 2\n'}
void setup() {
  pinMode(${light}, OUTPUT);
}

void loop() {
  digitalWrite(${light}, HIGH);
  delay(500);
  digitalWrite(${light}, LOW);
  delay(500);
}
`;
};

function python(board: BoardId): string {
  const [, , name] = board.split(':');
  const [note, pin] = /^(arduino:mbed_rp2040|rp2040:rp2040):/.test(board)
    ? ["# The Pico's own light has a name.", '"LED"']
    : name === 'esp32s3' || name === 'esp32c3'
      ? ['# This board has no plain light of its own. Join an LED and a resistor to GPIO 4.', '4']
      : ['# On most of these boards the light is on GPIO 2.', '2'];
  return `# Blink: the light on the board goes on and off, once a second.
from machine import Pin
from time import sleep

${note}
light = Pin(${pin}, Pin.OUT)

while True:
    light.on()
    sleep(0.5)
    light.off()
    sleep(0.5)
`;
}

/** A first program for a board. Only for a language that `whyNot` has nothing against. */
export function starterProgram(language: LanguageId, board: BoardId): string {
  switch (language) {
    case 'arduino':
      return arduino(board, 'Blink');
    case 'cpp':
      return isAvr(board) ? avrCpp(lightOf(board)) : arduino(board, 'Blink in C++', '#include <Arduino.h>\n');
    case 'c':
      return avrC(lightOf(board));
    case 'asm':
      return avrAssembly(lightOf(board), /cpu=8MHz/.test(board) ? 8_000_000 : 16_000_000);
    case 'python':
      return python(board);
    case 'rust':
      return '';
  }
}

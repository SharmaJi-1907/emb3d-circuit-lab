// The code files of a project: the sketch a new project starts with, and the order of the tabs.
import type { Sketch } from '@anu/contract';
import { MAIN_SKETCH } from '@anu/document';

/** What a project without code shows: the board's own light, blinking once a second. */
export const STARTER = `// Blink: the light on the board goes on and off, once a second.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`;

/** The main file first, the others by name. */
export const fileOrder = (sketch: Sketch): string[] =>
  [...sketch.keys()].sort((a, b) => (a === MAIN_SKETCH ? -1 : b === MAIN_SKETCH ? 1 : a.localeCompare(b, 'en', { numeric: true })));

/** The first lines of a new file. A header is only ever read once, however often it is included. */
export const starterFor = (name: string): string => (name.endsWith('.h') ? '#pragma once\n\n' : '');

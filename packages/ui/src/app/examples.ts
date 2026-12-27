// Small circuits to start from, as data in examples/. They are built with the same commands a user's own clicks give.
import { MAIN_SKETCH, type Command } from '@anu/document';
import { WITH_ARDUINO } from './examples/arduino.ts';
import { WITH_ARDUINO_MODULES } from './examples/arduino-modules.ts';
import { BASICS } from './examples/basics.ts';
import type { Example, PinName } from './examples/example.ts';
import { LOGIC } from './examples/logic.ts';
import { PARTS_AT_WORK } from './examples/parts.ts';
import { WITH_PICO } from './examples/python.ts';

export { GROUPS, type Example } from './examples/example.ts';

export const EXAMPLES: readonly Example[] = [...BASICS, ...PARTS_AT_WORK, ...LOGIC, ...WITH_ARDUINO, ...WITH_ARDUINO_MODULES, ...WITH_PICO];

/** The commands that build an example on an empty page. Its own names serve as IDs until they are taken. */
export function buildExample(example: Example): Command[] {
  const end = (name: PinName): { part: string; pin: string } => {
    const [part = '', pin = ''] = name.split('.');
    return { part, pin };
  };
  return [
    ...Object.entries(example.parts).flatMap(([id, { mirror, ...p }]): Command[] => [{ do: 'add-part', id, ...p }, ...(mirror ? [{ do: 'mirror', ids: [id] } as const] : [])]),
    ...example.wires.map(([from, to, ...bends]): Command => ({ do: 'add-wire', from: end(from), to: end(to), bends })),
    ...([1, 2] as const).flatMap((channel): Command[] => {
      const at = example.probes?.[channel];
      return at ? [{ do: 'set-probe', channel, at: end(at) }] : [];
    }),
    ...(example.code === undefined ? [] : [{ do: 'add-file', name: example.file ?? MAIN_SKETCH, text: example.code } as const]),
  ];
}

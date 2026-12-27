// `pins.h`: which part is on which pin of the board, taken from the circuit.
import { describe, expect, it } from 'vitest';
import { netsOf } from '@anu/document';
import type { Editor } from '../src/app/editor.ts';
import { buildExample, EXAMPLES } from '../src/app/examples.ts';
import { isOurs, pinNames, pinsHeader } from '../src/logic/pins.ts';
import { add, defOf, newEditor, pin, wire } from './helpers.ts';

const names = (editor: Editor): [string, string, string][] => {
  const board = [...editor.circuit.parts.values()].find((p) => defOf(p.type)?.board)!;
  return pinNames(editor.circuit, defOf, netsOf(editor.circuit, defOf, 1), board).map((n) => [n.name, n.pin, n.about]);
};

describe('pin names', () => {
  it('names the LED behind its resistor, a button, and the knob on an analog pin', () => {
    const e = newEditor();
    const uno = add(e, 'arduino-uno', 0, 0);
    const [r, led, gnd] = [add(e, 'resistor', 12, -4), add(e, 'led', 20, -4), add(e, 'ground', 26, 0)];
    wire(e, pin(uno, 'd9'), pin(r, '1'));
    wire(e, pin(r, '2'), pin(led, 'a'));
    wire(e, pin(led, 'k'), pin(gnd, 'gnd'));
    const button = add(e, 'push-button', 14, 12);
    wire(e, pin(uno, 'd2'), pin(button, '1'));
    wire(e, pin(button, '2'), pin(gnd, 'gnd'));
    const knob = add(e, 'potentiometer', -16, 4);
    wire(e, pin(uno, 'a0'), pin(knob, 'w'));
    wire(e, pin(uno, '5v'), pin(knob, '1'));
    wire(e, pin(uno, 'gnd1'), pin(knob, '2'));
    const label = (id: string): string => e.circuit.parts.get(id)!.label;
    expect(names(e)).toEqual([
      [`${label(button)}_PIN`, '2', label(button)],
      [`${label(led)}_PIN`, '9', `${label(led)}, through ${label(r)}`],
      [`${label(knob)}_PIN`, 'A0', label(knob)],
    ]);
  });

  it('a pull-up resistor to 5 V does not hide the button, and does not lead to what else is on 5 V', () => {
    const e = newEditor();
    const uno = add(e, 'arduino-uno', 0, 0);
    const [r, button, other] = [add(e, 'resistor', 12, 10), add(e, 'push-button', 14, 14), add(e, 'led', -20, 0)];
    wire(e, pin(uno, 'd4'), pin(button, '1'));
    wire(e, pin(uno, 'd4'), pin(r, '1'));
    wire(e, pin(r, '2'), pin(uno, '5v'));
    wire(e, pin(uno, '5v'), pin(other, 'a'));
    expect(names(e).map((n) => n.slice(0, 2))).toEqual([[`${e.circuit.parts.get(button)!.label}_PIN`, '4']]);
  });

  it('gives every part a name of its own, whatever the labels are, and none that the Arduino core has', () => {
    const e = newEditor();
    const uno = add(e, 'arduino-uno', 0, 0);
    const on = (at: string, label: string, y: number): void => {
      const part = add(e, 'push-button', 14, y);
      e.run('Rename', { do: 'set-label', part, label });
      wire(e, pin(uno, at), pin(part, '1'));
    };
    on('a3', 'बटन', -20);
    on('d5', '9lives', -10);
    on('d6', 'part 9lives', 0);
    on('d7', 'Part_9Lives', 10);
    on('d8', 'PART_9LIVES_PIN_2', 20);
    const found = names(e);
    expect(found.map(([name, at]) => [name, at])).toEqual([
      ['PART_9LIVES_PIN', '5'],
      ['PART_9LIVES_PIN_2', '6'],
      ['PART_9LIVES_PIN_3', '7'],
      ['PART_9LIVES_PIN_2_PIN', '8'],
      ['PART_ON_A3', 'A3'],
    ]);
  });

  it('a chip on two pins has a name for each, and a pin joined straight to ground has none', () => {
    const e = newEditor();
    const uno = add(e, 'arduino-uno', 0, 0);
    const [chip, gnd] = [add(e, '74hc08', 20, 0), add(e, 'ground', 20, 14)];
    const [first, second] = defOf('74hc08')!.pins;
    wire(e, pin(uno, 'd5'), pin(chip, first!.id));
    wire(e, pin(uno, 'd6'), pin(chip, second!.id));
    wire(e, pin(uno, 'd7'), pin(gnd, 'gnd'));
    const all = names(e);
    expect(all.map((n) => n[1])).toEqual(['5', '6']);
    expect(new Set(all.map((n) => n[0])).size).toBe(2);
    for (const [name] of all) expect(name).toMatch(/^[A-Z][A-Z0-9_]*_PIN$/);
  });

  it('any label becomes a name that C++ takes and a comment that ends with its line', () => {
    const e = newEditor();
    const uno = add(e, 'arduino-uno', 0, 0);
    for (const [i, label] of ['मोटर', '2nd light!', 'a\\', 'x */ y'].entries()) {
      const led = add(e, 'led', 20, 4 * i);
      e.doc.run('Name', { do: 'set-label', part: led, label });
      wire(e, pin(uno, `d${8 + i}`), pin(led, 'a'));
    }
    const board = e.circuit.parts.get(uno)!;
    const text = pinsHeader(pinNames(e.circuit, defOf, netsOf(e.circuit, defOf, 1), board), board.label);
    const lines = text.split('\n').filter((l) => l.startsWith('#define'));
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line).toMatch(/^#define [A-Z][A-Z0-9_]* +(\d+|A\d) +\/\/ [^\\]*$/);
    expect(new Set(lines.map((l) => l.split(/ +/)[1])).size).toBe(4);
    expect(lines[0]).toMatch(/^#define PART_ON_8 +8 +\/\/ मोटर$/);
    expect(isOurs(text)).toBe(true);
  });

  it('the knob example has its LED and its knob', () => {
    const e = newEditor();
    e.doc.run('Example', buildExample(EXAMPLES.find((x) => x.id === 'uno-knob')!));
    expect(names(e).map((n) => n.slice(0, 2))).toEqual([['LED1_PIN', '9'], ['RV1_PIN', 'A0']]);
  });
});

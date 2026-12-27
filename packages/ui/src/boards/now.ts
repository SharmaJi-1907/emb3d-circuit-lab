// What the thing in the Library is doing in the open circuit: the live numbers of the picked pin, or of the whole part.
import type { Part } from '@anu/contract';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { h, setText } from '../core/dom.ts';
import { joinedTo, listWords } from '../logic/describe.ts';
import { reading } from '../logic/values.ts';
import type { Item, ItemPin } from './items.ts';

/** A light counts as on above this brightness. */
export const LIT = 0.3;

export interface NowParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly buttons: { readonly power: HTMLElement; readonly circuit: HTMLElement };
  /** The part of the circuit that is this one. */
  inCircuit(): Part | undefined;
}
export interface Now {
  readonly el: HTMLElement;
  /** Fills in the numbers as they are at this moment. */
  refresh(): void;
}

const row = (name: string, value: HTMLElement): HTMLElement => h('div', {}, h('dt', {}, name), value);
const value = (name: string): HTMLElement => h('dd', { 'data-reading': name });

/** Null when it cannot be put into a circuit. */
export function makeNow({ def, board }: Item, pin: ItemPin | undefined, { editor, live, buttons, inCircuit }: NowParts): Now | null {
  if (!def) return null;
  const part = inCircuit();
  if (!part) {
    if (pin) return null;
    const words = `The circuit has no ${def.name} yet. Add one to see its pins working.`;
    return { el: h('section', { class: 'board-live' }, h('h3', {}, 'In the circuit'), h('p', { class: 'soft' }, words)), refresh: () => {} };
  }
  const onPart = pin === undefined || def.pins.some((p) => p.id === pin.id);
  const [volts, amps, power, program, lamp, joined] = [value('volts'), value('amps'), value('power'), value('program'), value('light'), h('p', { class: 'soft' })];
  const lit = board?.solids.find((s) => s.light && s.light.from !== 'power');
  const refresh = (): void => {
    const now = inCircuit();
    if (!now) return;
    setText(power, live.on ? (live.trouble ?? (live.paused ? 'On, paused' : 'On')) : 'Off');
    if (pin && onPart) {
      const end = { part: now.id, pin: pin.id };
      const measured = live.volts(end);
      setText(volts, !live.on ? '—' : Number.isFinite(measured) ? reading(measured, 'V') : 'Not held by anything');
      setText(amps, live.on ? reading(live.amps(now.id, pin.id), 'A') : '—');
      const others = joinedTo(editor.circuit, editor.defOf, live.nets, end);
      setText(joined, others.length ? `Joined to ${listWords(others)}.` : 'Nothing is joined to this pin.');
    } else if (!pin && board) {
      setText(program, live.programOn(now.id) || 'None. Build and run one on the Code screen.');
      setText(lamp, live.on && live.glow(now.id) > LIT ? 'On' : 'Off');
    }
  };
  const whole = board ? [row('Program', program), ...(lit ? [row(lit.name?.split(',')[0] ?? 'Light', lamp)] : [])] : [];
  const el = h(
    'section',
    { class: 'board-live' },
    h('h3', {}, `Now, on ${part.label} in the circuit`),
    pin && !onPart
      ? h('p', { class: 'soft' }, `${part.label} in the circuit has no pin ${pin.name}.`)
      : h('dl', { class: 'board-readings' }, row('Power', power), ...(pin ? [row('Voltage', volts), row('Current into the pin', amps)] : whole)),
    pin && onPart && joined,
    h('div', { class: 'buttons' }, buttons.power, buttons.circuit),
  );
  return { el, refresh };
}

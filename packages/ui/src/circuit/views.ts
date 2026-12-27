// The switch between the schematic, the 3D breadboard and both side by side, with the divider between the two.
import type { Commands } from '../app/commands.ts';
import { attr, h } from '../core/dom.ts';
import type { Bench } from '../bench/index.ts';

export type ViewName = 'schematic' | 'both' | 'bench';
const NAMES: readonly (readonly [ViewName, string])[] = [
  ['schematic', 'Schematic'],
  ['both', 'Both'],
  ['bench', '3D breadboard'],
];
const KEY = 'anu:view';
/** The schematic's share of the width in Both, in per cent. */
const [LEAST, MOST, START] = [25, 75, 44];
/** Below this width two views side by side are both too small to work in. */
const WIDE = 1280;

interface Kept {
  readonly view: ViewName;
  readonly share: number;
}

function kept(): Kept {
  const fresh: Kept = { view: innerWidth >= WIDE ? 'both' : 'schematic', share: START };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return fresh;
    const { view, share } = saved as Record<string, unknown>;
    return { view: NAMES.find(([name]) => name === view)?.[0] ?? fresh.view, share: typeof share === 'number' ? Math.max(LEAST, Math.min(MOST, share)) : START };
  } catch {
    // Storage can be switched off, or hold something old. Then the choice lasts until the window closes.
    return fresh;
  }
}

export interface Views {
  /** The switch itself, for the tool bar. */
  readonly bar: HTMLElement;
  /** Holds the schematic, the divider and the bench. */
  readonly el: HTMLElement;
  readonly view: ViewName;
  set(view: ViewName): void;
  /** The screen came to the front or went away: the bench draws only while it can be seen. */
  inFront(on: boolean): void;
}

export function makeViews(schematic: HTMLElement, bench: Bench, commands: Commands, changed: (view: ViewName) => void): Views {
  let { view, share } = kept();
  let front = true;
  const keep = (): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ view, share }));
    } catch {
      // As above.
    }
  };
  const buttons = NAMES.map(([name, text]) => h('button', { type: 'button', class: 'segment', 'data-view': name, onclick: () => set(name) }, text));
  const bar = h('div', { class: 'segments view-switch', role: 'group', 'aria-label': 'View' }, ...buttons);
  const divider = h('div', { class: 'divider', role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Width of the schematic', 'aria-valuemin': LEAST, 'aria-valuemax': MOST, title: 'Drag to give one side more room' });
  const place = h('div', { class: 'bench-place' }, bench.el);
  const el = h('div', { class: 'views' }, schematic, divider, place);

  const show = (): void => {
    attr(el, 'data-view', view);
    el.style.setProperty('--share', `${share}%`);
    attr(divider, 'aria-valuenow', Math.round(share));
    attr(divider, 'hidden', view !== 'both');
    attr(schematic, 'hidden', view === 'bench');
    attr(place, 'hidden', view === 'schematic');
    NAMES.forEach(([name], i) => attr(buttons[i]!, 'aria-pressed', String(name === view)));
    bench.show(front && view !== 'schematic');
  };
  const set = (next: ViewName): void => {
    if (next === view) return;
    view = next;
    keep();
    show();
    commands.refreshed.emit();
    changed(view);
  };
  const widen = (to: number): void => {
    share = Math.max(LEAST, Math.min(MOST, to));
    show();
  };

  divider.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    divider.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  divider.addEventListener('pointermove', (e) => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    widen(((e.clientX - r.left) / r.width) * 100);
  });
  divider.addEventListener('pointerup', keep);
  divider.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -2, ArrowRight: 2, Home: LEAST - share, End: MOST - share }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    widen(share + step);
    keep();
  });
  divider.addEventListener('dblclick', () => (widen(START), keep()));

  commands.addFor(
    'circuit',
    ...NAMES.map(([name, text], i) => ({ id: `view-${name}`, name: `View: ${text}`, group: 'View' as const, keys: [`Alt+${i + 1}`], words: ['switch', '3d', 'breadboard', 'drawing', 'side by side'], run: () => set(name), isOn: () => view === name })),
  );
  show();
  return {
    bar,
    el,
    get view() {
      return view;
    },
    set,
    inFront: (on) => {
      front = on;
      bench.show(front && view !== 'schematic');
    },
  };
}

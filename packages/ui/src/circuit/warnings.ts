// What is wrong with the circuit, in plain words. Clicking a warning picks its parts.
import type { Warning, WarningLevel } from '@anu/contract';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';
import { Signal } from '../core/signal.ts';
import { listWords } from '../logic/describe.ts';

/** The word and the shape say how bad it is, not only the colour. */
const LEVELS: Readonly<Record<WarningLevel, readonly [word: string, icon: IconName]>> = { danger: ['Danger', 'danger'], warn: ['Warning', 'warn'], info: ['Note', 'info'] };
const ORDER: readonly WarningLevel[] = ['danger', 'warn', 'info'];

export class Warnings {
  readonly el: HTMLElement;
  /** A new warning, for the live region. */
  readonly appeared = new Signal<string>();
  readonly chosen = new Signal<readonly string[]>();
  /** How many there are now, and how bad the worst one is. */
  readonly counted = new Signal<{ readonly count: number; readonly worst: WarningLevel | null }>();
  private readonly list = h('ul', { class: 'warnings-list' });
  private readonly calm = h('p', { class: 'soft' });
  private readonly editor: Editor;
  private readonly live: Live;
  private shown = '';
  private known = new Set<string>();

  constructor(editor: Editor, live: Live) {
    this.editor = editor;
    this.live = live;
    this.el = h('section', { class: 'warnings', 'aria-label': 'Warnings' }, h('div', { class: 'scroll' }, this.calm, this.list));
    live.changed.on(() => this.update());
    live.stateChanged.on(() => this.update());
    this.update();
  }

  private update(): void {
    const { frame, on, trouble } = this.live;
    const warnings: readonly Warning[] = trouble ? [{ code: 'simulator', level: 'danger', text: trouble, parts: [] }] : (frame?.warnings ?? []);
    setText(this.calm, on ? (frame ? 'Nothing is wrong.' : '') : 'Switch the power on, and Anu checks the circuit for mistakes.');
    attr(this.calm, 'hidden', warnings.length > 0);
    // Built again only when something changed, or a button would vanish under the finger.
    const mark = JSON.stringify(warnings);
    if (mark === this.shown) return;
    this.shown = mark;
    const sorted = [...warnings].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
    this.counted.emit({ count: sorted.length, worst: sorted[0]?.level ?? null });
    this.list.replaceChildren(...sorted.map((w) => this.row(w)));
    const keys = new Set(sorted.map((w) => `${w.code} ${w.parts.join()}`));
    for (const w of sorted) if (!this.known.has(`${w.code} ${w.parts.join()}`)) this.appeared.emit(`${LEVELS[w.level][0]}: ${w.text}`);
    this.known = keys;
  }

  private row(w: Warning): HTMLElement {
    const [word, picture] = LEVELS[w.level];
    const names = w.parts.flatMap((id) => this.editor.circuit.parts.get(id)?.label ?? []);
    const text = [icon(picture), h('span', {}, h('strong', {}, `${word}${names.length ? `, ${listWords(names)}` : ''}: `), w.text)];
    return h('li', { class: w.level, 'data-code': w.code }, names.length ? h('button', { type: 'button', class: 'warning', title: 'Show it in the circuit', onclick: () => this.chosen.emit(w.parts) }, ...text) : h('div', { class: 'warning' }, ...text));
  }
}

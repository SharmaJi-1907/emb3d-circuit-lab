// The debugger's panel of the code lab: where the program stands, the buttons that take it on, and what its variables
// hold. It takes the place of the Result panel while a program that was built for debugging is on the board.
import type { DebugInfo, DebugStop } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';
import { changed, NOT_SET, valuesOf, variablesAt, type Running, type Shown } from '../logic/debug.ts';

/** How things stand with the program that is being debugged. */
export interface DebugState {
  readonly info: DebugInfo;
  /** Where it stopped, with the functions that are running (the innermost first). Null: it runs. */
  readonly stop: DebugStop | null;
  readonly running: readonly Running[];
  /** The circuit was paused by the user, with the program in it. */
  readonly circuitPaused: boolean;
  /** The code is no longer the code the program was built from. */
  readonly stale: boolean;
  /** A pause found no program to pause. */
  readonly notPaused: boolean;
  /** The lines the user marked, as the editor has them. */
  readonly stops: readonly { readonly file: string; readonly line: number }[];
}

export interface DebugNeeds {
  readonly commands: Commands;
  /** Shows a line of the code. */
  jump(file: string, line: number): void;
}

const NO_VALUE = 'no value here';
const NO_VALUE_WHY = 'The program does not keep this value in memory here: it is never used, it never changes, or its function is just beginning or ending.';
const NOT_SET_WHY = 'The program has not yet run the line that gives this variable its first value.';
const named = (running: Running): string => (running.interrupt ? 'an interrupt routine' : `${running.name}()`);
const placed = (running: Running): string => `line ${running.line} of ${running.file}`;

/** The headline and the sentence below it. */
export function debugWords({ stop, running, circuitPaused, stops }: Pick<DebugState, 'stop' | 'running' | 'circuitPaused' | 'stops'>): readonly [look: 'run' | 'stop', head: string, more: string] {
  if (!stop) {
    if (circuitPaused) return ['stop', 'The circuit is paused', 'Run on the Circuit screen starts it again. Pause shows where the program is.'];
    return ['run', 'Running', stops.length ? 'It stops when it comes to a line you marked.' : 'Mark a line to stop at: click beside its number, or press F9 on it.'];
  }
  const at = running.findIndex((r) => r.file !== null);
  const user = running[at];
  if (!user) return ['stop', 'Paused in the board’s own code', 'Next line goes on to the next line of your code.'];
  // The functions between the stop and the user's line belong to the board or a library.
  const inside = at > 0 ? ` The program is inside ${running[at - 1]!.name || 'the board’s own code'}${running[at - 1]!.name ? '()' : ''} there.` : '';
  const outer = running.slice(at + 1).find((r) => r.file !== null);
  const from = !outer ? '' : user.interrupt ? ` It interrupted ${placed(outer)}.` : ` Called from ${placed(outer)}.`;
  return ['stop', `${stop.why === 'pause' ? 'Paused' : 'Stopped'} at line ${user.line}`, `of ${user.file}, in ${named(user)}.${inside}${from}`];
}

const LOOKS: Readonly<Record<'run' | 'stop', IconName>> = { run: 'play', stop: 'pause' };

export class DebugPanel {
  readonly el: HTMLElement;
  private readonly needs: DebugNeeds;
  private readonly head = h('p', { class: 'verdict', role: 'status' });
  private readonly more = h('p', { class: 'soft' });
  private readonly note = h('p', { class: 'debug-note', hidden: true });
  private readonly values = h('div', { class: 'debug-values' });
  private readonly marks = h('div', { class: 'debug-stops' });
  private readonly go: HTMLElement;
  private readonly pause: HTMLElement;
  /** The stop whose values are shown, and every value at the one before it. */
  private shown: DebugStop | null = null;
  private now: Map<string, string | null> | null = null;
  private before: Map<string, string | null> | null = null;
  private program: DebugInfo | null = null;
  private listed = '';
  /** The structs and arrays the user opened: they stay open from stop to stop. */
  private readonly opened = new Set<string>();

  constructor(needs: DebugNeeds) {
    this.needs = needs;
    const button = (id: string, label: string): HTMLElement => needs.commands.button(id, { label, class: 'button small' });
    [this.go, this.pause] = [button('debug-go', 'Go on'), button('debug-pause', 'Pause')];
    this.el = h(
      'aside',
      { class: 'debug', 'aria-label': 'Debug', hidden: true },
      h('div', { class: 'panel-head' }, h('h2', {}, 'Debug')),
      h(
        'div',
        { class: 'scroll' },
        this.head,
        this.more,
        this.note,
        h('div', { class: 'debug-steps', role: 'group', 'aria-label': 'Go on or step' }, this.go, this.pause, button('debug-next', 'Next line'), button('debug-into', 'Into'), button('debug-out', 'Out')),
        this.values,
        this.marks,
      ),
    );
  }

  /** Shows how things stand. Null: nothing is being debugged, and the panel goes. */
  show(state: DebugState | null): void {
    attr(this.el, 'hidden', !state);
    if (!state) {
      this.shown = this.now = this.before = this.program = null;
      this.values.replaceChildren();
      return;
    }
    // Another program: what the one before held says nothing about this one.
    if (state.info !== this.program) {
      [this.program, this.shown, this.now, this.before] = [state.info, null, null, null];
      this.opened.clear();
    }
    const [look, head, more] = debugWords(state);
    if (this.head.dataset.look !== look || this.head.textContent !== head) this.head.replaceChildren(icon(LOOKS[look]), h('strong', {}, head));
    attr(this.head, 'data-look', look);
    setText(this.more, more);
    // Go on and Pause share one place. The one that can do nothing now is away, and hands the focus to the other.
    const [here, away] = state.stop ? [this.go, this.pause] : [this.pause, this.go];
    const focused = document.activeElement === away;
    attr(away, 'hidden', true);
    attr(here, 'hidden', false);
    if (focused) here.focus();
    const note = state.stale ? 'The code has changed since this program was built. Press Debug to go on with the new code.' : state.notPaused ? 'The program is not running, so there is nothing to pause. Does the board have power?' : '';
    setText(this.note, note);
    attr(this.note, 'hidden', !note);
    this.showValues(state);
    this.showStops(state.stops);
  }

  private showValues({ info, stop, running }: DebugState): void {
    // While the program runs, the values of the last stop stay, dimmed: a step would make them flicker otherwise.
    attr(this.values, 'data-old', !stop);
    if (!stop || stop === this.shown) return;
    const user = running.find((r) => r.file !== null) ?? running[0];
    const { own, outside } = user ? variablesAt(info, stop, user) : { own: [], outside: variablesAt(info, stop, { name: '', file: null, line: 0, interrupt: false, frame: { pc: -1, base: 0, registers: [] }, address: -1 }).outside };
    [this.before, this.now, this.shown] = [this.now, valuesOf([...own, ...outside]), stop];
    this.values.replaceChildren(
      ...(own.length && user ? [this.table(`In ${named(user)}`, own)] : []),
      ...(outside.length ? [this.table('For the whole program', outside)] : []),
      ...(own.length || outside.length ? [] : [h('p', { class: 'soft' }, 'This code has no variables to show.')]),
    );
  }

  private table(title: string, list: readonly Shown[]): HTMLElement {
    return h('table', { class: 'vars' }, h('caption', {}, title), h('tbody', {}, ...list.map((item) => this.row(item))));
  }

  private row(item: Shown): HTMLElement {
    const isNew = changed(item, this.before);
    const words = item.value === null ? ([NO_VALUE, NO_VALUE_WHY] as const) : item.value === NOT_SET ? ([NOT_SET, NOT_SET_WHY] as const) : null;
    const value = words ? h('span', { class: 'soft', title: words[1] }, words[0]) : h('span', { class: 'var-value' }, item.value);
    const mark = isNew && h('span', { class: 'var-changed', title: 'Another value than at the last stop' }, 'changed');
    const toggled = (event: Event): void => void ((event.currentTarget as HTMLDetailsElement).open ? this.opened.add(item.key) : this.opened.delete(item.key));
    return h(
      'tr',
      { 'data-var': item.key, 'data-changed': isNew || null },
      // The spaces are for screen readers, which would read "countint" and "10changed" without them.
      h('th', { scope: 'row' }, h('span', { class: 'var-name' }, item.name), ' ', h('span', { class: 'var-type' }, item.type)),
      // What is inside a struct or an array opens on a click.
      h('td', {}, item.parts.length ? h('details', { open: this.opened.has(item.key), ontoggle: toggled }, h('summary', {}, value, mark && ' ', mark), h('table', { class: 'vars inner' }, h('tbody', {}, ...item.parts.map((part) => this.row(part))))) : h('span', {}, value, mark && ' ', mark)),
    );
  }

  private showStops(stops: DebugState['stops']): void {
    const listed = JSON.stringify(stops);
    if (listed === this.listed) return;
    this.listed = listed;
    if (!stops.length) return this.marks.replaceChildren();
    const go = ({ file, line }: DebugState['stops'][number]): HTMLElement => h('li', {}, h('button', { type: 'button', class: 'link', title: 'Go to this line', onclick: () => this.needs.jump(file, line) }, `${file}, line ${line}`));
    this.marks.replaceChildren(h('h3', {}, 'Stops'), h('ul', {}, ...stops.map(go)), this.needs.commands.button('stops-clear', { label: 'Remove all stops', class: 'button small' }));
  }
}

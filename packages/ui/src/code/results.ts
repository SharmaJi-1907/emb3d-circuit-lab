// What came of the last build, run or upload: one clear line first, then the memory the program takes, the problems in
// plain words with the compiler's own text below, and what the connection doctor found.
import type { BuildIssue, BuildResult, Finding } from '@anu/contract';
import type { ProgramState } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';
import type { Builder, Work } from './builder.ts';

function runningText({ label, power, fed, lit, light, state }: NonNullable<ReturnType<ResultNeeds['running']>>): string {
  if (!power) return `The program is on ${label}. The power is off.`;
  if (!fed) return `The program is on ${label}, but no power reaches the board. Tick “Powered by USB” for it, or join a supply.`;
  if (state === 'loading') return `The program is being put on ${label}…`;
  if (state === 'ended') return `The program on ${label} has ended. You can still type Python in the serial monitor.`;
  return `Running on ${label} in the circuit. Its ${light} is ${lit ? 'on' : 'off'}.`;
}

export interface ResultNeeds {
  readonly builder: Builder;
  /** The board in the circuit that has the program, whether the power is on and reaches the board, and whether its own light is lit. */
  running(): { readonly label: string; readonly power: boolean; readonly fed: boolean; readonly lit: boolean; /** What the board's own light is called. */ readonly light: string; readonly state?: ProgramState | undefined } | null;
  /** The code is Python, which is not built. */
  python(): boolean;
  /** Why the program could not start on its board, or null. */
  trouble(): string | null;
  /** Goes to the place in the code that a problem is about. */
  jump(issue: BuildIssue): void;
  getTools(): void;
  showPacks(): void;
  showCircuit(): void;
}

const WORKING: Readonly<Record<Work, string>> = { build: 'Building…', upload: 'Uploading. Do not unplug the board.', examine: 'Checking the connection…', tools: 'Getting the build tools…' };

/** Everything that is fetched, for 64-bit Linux: arduino-cli 17.6 MB, the lists 5.0 MB, its helper tools 9.7 MB (measured on 2026-12-27, EXPERIMENTS.md). */
export const TOOLS_SIZE = 'about 32 MB';

const CHECKS: Readonly<Record<Finding['check'], string>> = { cable: 'Cable', permission: 'Permission', busy: 'Port in use', chip: 'Chip', board: 'Board chosen', wiring: 'Wiring' };
const STATES: Readonly<Record<Finding['state'], readonly [word: string, icon: IconName, look: string]>> = { ok: ['OK', 'check', 'fine'], problem: ['Problem', 'danger', 'danger'], unknown: ['Not checked', 'help', 'unknown'] };

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const bytes = (n: number): string => n.toLocaleString('en');

type Look = 'idle' | 'busy' | 'good' | 'warn' | 'bad';
const LOOKS: Readonly<Record<Look, IconName>> = { idle: 'info', busy: 'build', good: 'check', warn: 'warn', bad: 'danger' };

/** The one line that says how things stand. */
export function verdict(result: BuildResult | null, fresh: boolean, python = false): readonly [look: Look, text: string, more: string] {
  if (python) {
    if (!result) return ['idle', 'Python needs no build', 'Run starts the program on the board in your circuit. With a real board, press Run on the board.'];
    if (!fresh) return ['warn', 'The code has changed', 'What is below belongs to the run before. Run it again to see how it stands now.'];
    return ['bad', 'The program stopped with an error', 'Click it to go to its line.'];
  }
  if (!result) return ['idle', 'Not built yet', 'Build checks the code. Run also starts it on the board in your circuit.'];
  if (!fresh) return ['warn', 'The code has changed', 'What is below belongs to the build before. Build again to see how it stands now.'];
  if (result.ok) {
    const warnings = result.issues.length;
    return warnings ? ['warn', `Built, with ${count(warnings, 'warning')}`, 'The program can run, but look at what the compiler noticed: it may not do what you meant.'] : ['good', 'Built. No problems found', ''];
  }
  switch (result.reason) {
    case 'errors': {
      const mistakes = result.issues.filter((i) => i.level === 'error').length;
      return ['bad', `${count(Math.max(1, mistakes), 'mistake')} to fix`, 'Click one to go to its line. Often fixing the first makes the others go away.'];
    }
    case 'no-tools':
      return ['warn', 'The build tools are missing', result.text];
    case 'no-pack':
      return ['warn', 'A board pack is missing', result.text];
    case 'stopped':
      return ['idle', 'Stopped', 'Nothing was built.'];
    case 'failed':
      return ['bad', 'The build could not be done', ''];
  }
}

/** A problem in plain words. The compiler's own text is shown below it. */
export function plainWords(issue: BuildIssue): string {
  if (issue.hint) return issue.hint;
  return issue.level === 'error' ? 'The compiler cannot go on here. Its own words are below.' : 'This builds, but the compiler is not sure that it is what you meant.';
}

export const whereOf = (issue: BuildIssue): string => (issue.file === null ? 'Not in your own files' : issue.line > 0 ? `${issue.file}, line ${issue.line}` : issue.file);

export class Results {
  readonly el: HTMLElement;
  private readonly needs: ResultNeeds;
  private readonly head = h('p', { class: 'verdict', role: 'status' });
  private readonly more = h('p', { class: 'soft' });
  private readonly bar = h('progress', { class: 'working', max: 1 });
  private readonly stop: HTMLElement;
  private readonly busy: HTMLElement;
  private readonly body = h('div', { class: 'result-body' });
  private readonly run = h('p', {});
  private readonly runBox: HTMLElement;
  private shown = '';

  constructor(needs: ResultNeeds, stopButton: HTMLElement) {
    this.needs = needs;
    this.stop = stopButton;
    this.busy = h('div', { class: 'busy', hidden: true }, this.bar, this.stop);
    this.runBox = h('section', { class: 'running', 'aria-label': 'On the virtual board', hidden: true }, this.run, h('button', { type: 'button', class: 'button small', onclick: () => needs.showCircuit() }, icon('circuit'), h('span', {}, 'Show the circuit')));
    this.el = h('aside', { class: 'results', 'aria-label': 'Result' }, h('div', { class: 'panel-head' }, h('h2', {}, 'Result')), h('div', { class: 'scroll' }, this.head, this.more, this.busy, this.runBox, this.body));
  }

  readonly update = (): void => {
    const { builder } = this.needs;
    const { work, progress, result } = builder;
    const [look, text, more] = work ? (['busy', WORKING[work], progress?.text ?? ''] as const) : verdict(result, builder.fresh, this.needs.python());
    if (this.head.dataset.look !== look || this.head.textContent !== text) this.head.replaceChildren(icon(LOOKS[look]), h('strong', {}, text));
    attr(this.head, 'data-look', look);
    setText(this.more, more);
    attr(this.more, 'hidden', !more);
    attr(this.busy, 'hidden', !work);
    // Without a share nobody knows how far it is, and the bar shows that it is alive instead.
    if (progress?.share === null || progress?.share === undefined) this.bar.removeAttribute('value');
    else this.bar.value = progress.share;
    attr(this.stop, 'hidden', work !== 'build' && work !== 'tools');

    const running = this.needs.running();
    const trouble = this.needs.trouble();
    attr(this.runBox, 'hidden', !running && !trouble);
    setText(this.run, trouble ?? (running ? runningText(running) : ''));
    attr(this.runBox, 'data-look', trouble ? 'bad' : null);

    // Built again only when something changed, or a button would vanish under the finger.
    const mark = JSON.stringify([this.needs.python(), work === null, result, builder.fresh, builder.uploaded, builder.findings, builder.toolsTrouble, builder.forDebug]);
    if (mark === this.shown) return;
    this.shown = mark;
    this.body.replaceChildren(...this.parts(result));
  };

  private parts(result: BuildResult | null): Node[] {
    const { builder } = this.needs;
    const { uploaded, findings, toolsTrouble } = builder;
    const list: Node[] = [];
    if (uploaded) {
      list.push(
        h(
          'p',
          { class: 'verdict', 'data-look': uploaded.outcome.ok ? 'good' : 'bad', 'data-upload': uploaded.outcome.ok ? 'ok' : 'failed' },
          icon(uploaded.outcome.ok ? 'check' : 'danger'),
          h('strong', {}, !uploaded.outcome.ok ? 'The upload failed' : uploaded.tried ? 'The program runs on the real board' : 'The program is on the real board'),
        ),
      );
      if (!uploaded.outcome.ok) list.push(h('p', {}, uploaded.outcome.text));
      if (this.needs.python()) list.push(h('p', { class: 'soft' }, 'Python on a real board is new in Anu: tested with a stand-in, but not yet with a real board.'));
    }
    if (findings) list.push(h('h3', {}, 'Connection check'), h('ol', { class: 'findings' }, ...findings.map((f) => this.finding(f))));
    if (!result) return list;
    if (!result.ok && result.reason === 'no-tools') {
      list.push(h('button', { type: 'button', class: 'button main', 'data-get': 'tools', onclick: () => this.needs.getTools() }, `Get the build tools (${TOOLS_SIZE})`));
      if (toolsTrouble) list.push(h('p', { class: 'error', role: 'alert' }, toolsTrouble));
    }
    if (!result.ok && result.reason === 'no-pack') list.push(h('button', { type: 'button', class: 'button main', 'data-get': 'pack', onclick: () => this.needs.showPacks() }, 'Show the board packs'));
    if (!result.ok && result.reason === 'failed') list.push(h('pre', { class: 'compiler' }, result.text));
    if (result.ok) list.push(use('Program memory', result.flash), use('Memory for variables', result.memory));
    if (result.ok && builder.forDebug) list.push(h('p', { class: 'soft' }, 'Built for Debug, which makes the program a little bigger. Upload builds it again for the real board.'));
    if (result.issues.length) list.push(h('ul', { class: 'problems' }, ...result.issues.map((i) => this.problem(i))));
    return list;
  }

  private problem(issue: BuildIssue): HTMLElement {
    const mistake = issue.level === 'error';
    const text = [
      icon(mistake ? 'danger' : 'warn'),
      h('span', { class: 'problem-text' }, h('strong', {}, `${mistake ? 'Mistake' : 'Warning'}: ${whereOf(issue)}`), h('span', {}, plainWords(issue)), h('code', {}, issue.text)),
    ];
    return h(
      'li',
      { class: mistake ? 'danger' : 'warn' },
      issue.file === null ? h('div', { class: 'warning' }, ...text) : h('button', { type: 'button', class: 'warning', title: 'Go to this line', onclick: () => this.needs.jump(issue) }, ...text),
    );
  }

  private finding(f: Finding): HTMLElement {
    const [word, picture, look] = STATES[f.state];
    return h('li', { class: look }, icon(picture), h('span', {}, h('strong', {}, `${CHECKS[f.check]}: ${word}. `), f.text));
  }
}

/** How full a memory is, as words and as a bar. */
function use(name: string, { used, of }: { readonly used: number; readonly of: number }): HTMLElement {
  const share = of > 0 ? Math.min(1, used / of) : 0;
  const full = share >= 0.9;
  const fill = h('span', {});
  fill.style.width = `${(share * 100).toFixed(1)}%`;
  return h(
    'div',
    { class: 'use', 'data-full': full || null },
    h('div', { class: 'use-words' }, h('span', {}, name), h('span', { class: 'figure' }, `${bytes(used)} of ${bytes(of)} bytes (${Math.round(share * 100)}%)`)),
    h('div', { class: 'use-bar', role: 'meter', 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': of, 'aria-valuenow': used }, fill),
    full && h('p', { class: 'error' }, 'Almost full. A program that does not fit cannot be put on the board.'),
  );
}

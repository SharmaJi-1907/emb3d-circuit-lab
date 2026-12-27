// The serial monitor: what a board prints, a line to answer it, and a plotter for lines of numbers. The same panel
// listens to the virtual board in the circuit or to a real one on a port.
import type { CodeEvent, CodeTools, Port } from '@anu/contract';
import { themeChanged } from '../app/theme.ts';
import { colours } from '../circuit/colours.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { MOST_LINES, Plot, SerialLog } from '../logic/serial.ts';
import { drawPlot } from './plotter.ts';

export interface SerialNeeds {
  readonly code: CodeTools;
  /** The board in the circuit whose program is listened to, or null when there is none. */
  virtual(): { readonly id: string; readonly label: string } | null;
  /** Sends text to the program of the virtual board. */
  type(part: string, text: string): void;
  say(text: string): void;
  /** The board speaks Python: it takes a line only with a carriage return after it. */
  python(): boolean;
}

const VIRTUAL = 'virtual';
const SPEEDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400];
const ENDINGS: readonly (readonly [value: string, name: string])[] = [['\n', 'New line'], ['\r\n', 'Both (CR and LF)'], ['\r', 'Carriage return'], ['', 'No line ending']];
/** The text is shown again this often at most. Faster cannot be read, and costs time. */
const EVERY = 100;
/** Two thousand long lines take long to lay out. At least this many times as long is left to the rest of the window. */
const REST = 5;

const count = (n: number, one: string): string => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

export class SerialMonitor {
  readonly el: HTMLElement;
  private readonly needs: SerialNeeds;
  private readonly plot = new Plot();
  private readonly log = new SerialLog((line) => this.plot.add(line));
  private readonly out = h('pre', { class: 'serial-out scroll', tabindex: 0, role: 'log', 'aria-label': 'What the board printed' });
  private readonly canvas = h('canvas', { class: 'plot-screen', role: 'img', 'aria-label': 'Plot of the numbers the board printed' });
  private readonly legend = h('p', { class: 'plot-legend' });
  private readonly plotBox = h('div', { class: 'plot', hidden: true }, h('div', { class: 'plot-frame' }, this.canvas), this.legend);
  private readonly empty = h('p', { class: 'soft serial-empty' });
  private readonly note = h('span', { class: 'serial-note soft', role: 'status' });
  private readonly from = h('select', { class: 'field', id: 'serial-from', onchange: () => void this.listenTo(this.from.value) });
  private readonly speed = h('select', { class: 'field', id: 'serial-speed', onchange: () => void this.listenTo(this.from.value) }, ...SPEEDS.map((s) => h('option', { value: s }, `${s.toLocaleString('en')} baud`)));
  private readonly ending = h('select', { class: 'field', 'aria-label': 'What is sent after the text' }, ...ENDINGS.map(([value, name]) => h('option', { value }, name)));
  private readonly input = h('input', { class: 'field', 'aria-label': 'Text to send to the board', placeholder: 'Type here to send to the board', autocomplete: 'off', spellcheck: 'false', maxlength: 500 });
  private readonly pause: HTMLButtonElement;
  private readonly plotButton: HTMLButtonElement;
  private ports: readonly Port[] = [];
  /** `virtual`, or the port that is open. */
  private source = VIRTUAL;
  private paused = false;
  private plotting = false;
  /** What the screen shows: the log's and the plot's version. */
  private drawn = '';
  private lastDrawn = 0;
  private every = EVERY;
  private late: ReturnType<typeof setTimeout> | undefined;
  private linesAtPause = 0;
  private trouble = '';

  constructor(needs: SerialNeeds) {
    this.needs = needs;
    this.speed.value = '9600';
    this.pause = h('button', { type: 'button', class: 'tool', 'aria-pressed': 'false', 'data-serial': 'pause', onclick: () => this.setPaused(!this.paused) }, icon('pause'), h('span', {}, 'Pause'));
    this.plotButton = h('button', { type: 'button', class: 'tool', 'aria-pressed': 'false', 'data-serial': 'plot', title: 'Draw lines of numbers as curves', onclick: () => this.setPlotting(!this.plotting) }, icon('plot'), h('span', {}, 'Plot'));
    const clear = h('button', { type: 'button', class: 'tool', 'data-serial': 'clear', onclick: () => this.clear() }, icon('bin'), h('span', {}, 'Clear'));
    const send = h('button', { type: 'submit', class: 'button' }, icon('send'), h('span', {}, 'Send'));
    const form = h(
      'form',
      {
        class: 'serial-in',
        onsubmit: (e: Event) => {
          e.preventDefault();
          this.send();
        },
      },
      this.input,
      this.ending,
      send,
    );
    this.el = h(
      'section',
      { class: 'serial', 'aria-label': 'Serial monitor' },
      h(
        'div',
        { class: 'panel-head' },
        h('h2', {}, 'Serial monitor'),
        h('label', { class: 'inline', for: 'serial-from' }, 'From', this.from),
        h('label', { class: 'inline', for: 'serial-speed' }, 'Speed', this.speed),
        this.note,
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Serial monitor tools' }, this.plotButton, this.pause, clear),
      ),
      h('div', { class: 'serial-body' }, this.out, this.plotBox, this.empty),
      form,
    );
    new ResizeObserver(() => this.changed(true)).observe(this.plotBox);
    themeChanged.on(() => this.changed(true));
    this.fill();
    this.changed(true);
  }

  /** What the virtual board printed. */
  printed(part: string, text: string): void {
    if (this.source === VIRTUAL && part === this.needs.virtual()?.id) this.take(text);
  }

  /** Give it every event of the code tools. */
  hear(event: CodeEvent): void {
    if (event.type === 'ports') this.setPorts(event.ports);
    else if (event.type === 'serial') {
      if (this.source !== VIRTUAL) this.take(event.text);
    } else if (event.type === 'serial-closed' && this.source !== VIRTUAL) {
      this.source = VIRTUAL;
      this.trouble = event.text;
      this.fill();
      this.changed(true);
      this.needs.say(event.text);
    }
  }

  setPorts(ports: readonly Port[]): void {
    // A board that waits as a drive says nothing.
    this.ports = ports.filter((p) => !p.drive);
    this.fill();
  }

  /** The board in the circuit changed, or the screen came to the front: names and sizes may be new. */
  refresh(): void {
    this.fill();
    this.changed(true);
  }

  /** Another program starts on the virtual board: what the one before printed goes, or it would look like the new one's. */
  newProgram(): void {
    if (this.source === VIRTUAL) this.clear();
    this.refresh();
  }

  /** Lets go of a real port, so that a program can be uploaded through it. Answers how to take it again. */
  async release(port: string): Promise<() => void> {
    if (this.source !== port) return () => {};
    await this.needs.code.closeSerial().catch(() => {});
    return () => void this.listenTo(port);
  }

  /** Shows a port that is being opened by something else: a Python program that starts on a real board. */
  follow(port: string): void {
    this.trouble = '';
    this.source = port;
    this.clear();
    this.fill();
  }

  /** Listens to the virtual board again, without closing a port: it is closed already. */
  leave(): void {
    this.source = VIRTUAL;
    this.refresh();
  }

  private take(text: string): void {
    this.log.add(text);
    this.changed(false);
  }

  private fill(): void {
    const board = this.needs.virtual();
    this.from.replaceChildren(h('option', { value: VIRTUAL }, board ? `Virtual board ${board.label}` : 'Virtual board'), ...this.ports.map((p) => h('option', { value: p.id }, p.name)));
    if (this.source !== VIRTUAL && !this.ports.some((p) => p.id === this.source)) this.source = VIRTUAL;
    this.from.value = this.source;
    attr(this.ending, 'hidden', this.needs.python());
    // The virtual board hears at any speed.
    this.speed.disabled = this.source === VIRTUAL;
    attr(this.speed, 'title', this.source === VIRTUAL ? 'The virtual board works at any speed' : null);
  }

  private async listenTo(source: string): Promise<void> {
    const { code } = this.needs;
    this.trouble = '';
    if (this.source !== VIRTUAL) await code.closeSerial().catch(() => {});
    // Chosen before the port is open: a board may speak at once, and its first words belong on the screen.
    this.source = source;
    this.clear();
    if (source !== VIRTUAL) {
      const opened = await code.openSerial(source, Number(this.speed.value)).catch((): { ok: false; text: string } => ({ ok: false, text: 'The port could not be opened.' }));
      if (!opened.ok) {
        this.source = VIRTUAL;
        this.trouble = opened.text;
      }
    }
    this.fill();
    this.changed(true);
    if (this.trouble) this.needs.say(this.trouble);
  }

  private send(): void {
    const text = this.input.value + (this.needs.python() ? '\r' : this.ending.value);
    if (!text) return;
    const board = this.needs.virtual();
    if (this.source !== VIRTUAL) void this.needs.code.writeSerial(text).catch(() => {});
    else if (board) this.needs.type(board.id, text);
    this.input.value = '';
    this.input.focus();
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.linesAtPause = this.log.count + this.log.dropped;
    attr(this.pause, 'aria-pressed', String(paused));
    this.pause.replaceChildren(icon(paused ? 'play' : 'pause'), h('span', {}, paused ? 'Go on' : 'Pause'));
    this.changed(true);
  }

  private setPlotting(plotting: boolean): void {
    this.plotting = plotting;
    attr(this.plotButton, 'aria-pressed', String(plotting));
    attr(this.plotBox, 'hidden', !plotting);
    attr(this.out, 'hidden', plotting);
    this.changed(true);
  }

  private clear(): void {
    this.log.clear();
    this.plot.clear();
    this.linesAtPause = 0;
    this.drawn = '';
    this.changed(true);
  }

  /** Asks for the screen to be brought up to date: at once when the user did something, else no faster than can be read. */
  private changed(now: boolean): void {
    const wait = now ? 0 : this.lastDrawn + this.every - performance.now();
    if (wait > 0) {
      this.late ??= setTimeout(() => {
        this.late = undefined;
        soon(this.draw);
      }, wait);
      return;
    }
    soon(this.draw);
  }

  private readonly draw = (): void => {
    // Behind another screen: nothing to show, and the text is kept until it comes back.
    if (!this.el.offsetParent) return;
    this.lastDrawn = performance.now();
    const { log, plot } = this;
    const waiting = log.count + log.dropped - this.linesAtPause;
    setText(this.note, this.trouble || (this.paused ? `Paused. ${count(Math.max(0, waiting), 'new line')} waiting.` : log.dropped ? `Showing the last ${MOST_LINES.toLocaleString('en')} lines.` : ''));
    attr(this.note, 'data-look', this.trouble ? 'bad' : null);
    const nothing = log.count === 0 && log.text === '';
    setText(this.empty, nothing ? (this.needs.virtual() || this.source !== VIRTUAL ? `Nothing printed yet. ${this.needs.python() ? 'print("Hello") in a program' : 'Serial.println("Hello"); in a sketch'} shows up here.` : 'Nothing to listen to yet. Run a sketch, or choose the port of a real board.') : '');
    attr(this.empty, 'hidden', !nothing || this.plotting);
    const mark = `${log.version} ${plot.version} ${this.plotting}`;
    if (this.paused && this.drawn !== '') return;
    if (this.plotting) this.drawPlot();
    else if (mark !== this.drawn) {
      // Stays at the newest line, unless the user has scrolled up to read.
      const { out } = this;
      const began = performance.now();
      const atEnd = out.scrollHeight - out.scrollTop - out.clientHeight < 24;
      setText(out, log.text);
      if (atEnd) out.scrollTop = out.scrollHeight;
      this.lastDrawn = performance.now();
      this.every = Math.max(EVERY, (this.lastDrawn - began) * REST);
    }
    this.drawn = mark;
  };

  private drawPlot(): void {
    const { canvas, plot } = this;
    const frame = canvas.parentElement!;
    const [width, height] = [frame.clientWidth, frame.clientHeight];
    if (!width || !height) return;
    const ratio = devicePixelRatio;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const g = canvas.getContext('2d', { alpha: false })!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawPlot(g, width, height, plot, colours());
    const names = Array.from({ length: plot.series }, (_, i) => `${plot.names[i] ?? `Value ${i + 1}`}: ${plot.last[i] ?? '—'}`);
    this.legend.replaceChildren(...names.map((name, i) => h('span', { class: `series series-${i + 1}` }, h('span', { class: 'series-line', 'aria-hidden': 'true' }), name)));
  }
}

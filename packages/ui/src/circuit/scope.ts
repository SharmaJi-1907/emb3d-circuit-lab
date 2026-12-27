// The two-channel oscilloscope: its knobs, its readings, and the clips that join it to the circuit.
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import type { Commands } from '../app/commands.ts';
import { themeChanged } from '../app/theme.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { endName } from '../logic/describe.ts';
import { autoChannel, autoTime, COLUMNS, measure, steps125, type ChannelSetup, type Reading } from '../logic/measure.ts';
import { formatValue, parseValue, reading, valueText } from '../logic/values.ts';
import { colours } from './colours.ts';
import { drawScreen } from './scope-screen.ts';
import type { Tools } from './tools.ts';

const TIMES = steps125(-6, 0);
const VOLTS = steps125(-2, 1);
const CHANNELS = [1, 2] as const;
type Channel = (typeof CHANNELS)[number];

/** Numbers change this often. The picture is drawn with every frame. */
const EVERY = 200;
/** How often “Auto” goes to a faster screen to find out how fast a wave is, and how much faster each time. */
const [AUTO_TRIES, AUTO_FASTER] = [3, 50];

const options = (steps: readonly number[], unit: string): HTMLOptionElement[] => steps.map((s) => h('option', { value: s }, formatValue(s, unit)));

export class Scope {
  readonly el: HTMLElement;
  private readonly canvas = h('canvas', { class: 'scope-screen', role: 'img', 'aria-label': 'Oscilloscope screen' });
  private readonly editor: Editor;
  private readonly live: Live;
  private readonly tools: Tools;
  private readonly setups: [ChannelSetup, ChannelSetup] = [
    { voltsPerDivision: 5, position: 0 },
    { voltsPerDivision: 5, position: 0 },
  ];
  private time = 0.01;
  private trigger: { channel: Channel; level: number; slope: 'rise' | 'fall' } | null = null;
  private readings: [Reading | null, Reading | null] = [null, null];
  private lastReading = 0;
  private again: ReturnType<typeof setTimeout> | undefined;
  private drewTrace = false;

  private readonly timeSelect = h('select', { class: 'field', id: 'scope-time', onchange: () => this.setTime(Number(this.timeSelect.value)) }, ...options(TIMES, 's'));
  private readonly triggerSelect = h(
    'select',
    { class: 'field', id: 'scope-trigger', onchange: () => this.setTrigger() },
    ...[['', 'Off'], ['1 rise', '1, going up'], ['1 fall', '1, going down'], ['2 rise', '2, going up'], ['2 fall', '2, going down']].map(([value, text]) => h('option', { value }, text)),
  );
  private readonly level = h('input', { class: 'field number', id: 'scope-level', value: '0', autocomplete: 'off', onchange: () => this.setTrigger() });
  private readonly cards: readonly { clip: HTMLButtonElement; clipText: HTMLElement; off: HTMLButtonElement; volts: HTMLSelectElement; cells: Record<string, HTMLElement> }[];

  constructor(editor: Editor, live: Live, tools: Tools, commands: Commands) {
    this.editor = editor;
    this.live = live;
    this.tools = tools;
    const cards = CHANNELS.map((channel) => this.card(channel, commands));
    this.cards = cards.map((c) => c.parts);
    this.el = h(
      'section',
      { class: 'scope', 'aria-label': 'Oscilloscope' },
      h(
        'div',
        { class: 'panel-head' },
        h('h2', {}, 'Oscilloscope'),
        h('label', { class: 'inline', for: 'scope-time', title: 'Simulated time for each square of the screen' }, 'Time/div', this.timeSelect),
        h('label', { class: 'inline', for: 'scope-trigger', title: 'Holds the wave still: it starts where the voltage crosses the level' }, 'Trigger', this.triggerSelect),
        h('label', { class: 'inline', for: 'scope-level' }, 'at', this.level, h('span', { class: 'unit' }, 'V')),
        commands.button('scope-auto', { label: 'Auto', class: 'button small' }),
      ),
      h('div', { class: 'scope-body' }, h('div', { class: 'scope-frame' }, this.canvas), h('div', { class: 'channels' }, ...cards.map((c) => c.el))),
    );
    new ResizeObserver(this.redraw).observe(this.canvas);
    themeChanged.on(this.redraw);
    live.changed.on(() => {
      if (live.frame?.scope || this.drewTrace) this.redraw();
    });
    live.stateChanged.on(this.redraw);
    editor.changed.on(() => {
      this.showClips();
      this.redraw();
    });
    tools.changed.on(() => this.showClips());
    this.timeSelect.value = String(this.time);
    this.showVolts();
    this.showClips();
    this.tellSimulator();
  }

  /** Without a trigger the picture runs through. */
  setTime(seconds: number, trigger: Scope['trigger'] = this.trigger): void {
    clearTimeout(this.again);
    this.time = seconds;
    this.trigger = trigger;
    this.timeSelect.value = String(seconds);
    this.triggerSelect.value = trigger ? `${trigger.channel} ${trigger.slope}` : '';
    if (trigger) this.level.value = valueText(trigger.level, 'V');
    this.tellSimulator();
  }

  /** For both channels, with 0 V in the middle. */
  setVolts(voltsPerDivision: number): void {
    for (const c of CHANNELS) this.setups[c - 1] = { voltsPerDivision, position: 0 };
    this.showVolts();
    this.redraw();
  }

  /** Sets everything so that the wave can be seen. */
  auto(tries = AUTO_TRIES): void {
    if (!this.live.frame?.scope) {
      this.editor.refused.emit('Switch the power on and clip a channel to a wire first.');
      return;
    }
    this.takeReadings();
    const channel = CHANNELS.find((c) => this.readings[c - 1]?.hertz) ?? CHANNELS.find((c) => this.readings[c - 1]);
    if (!channel) {
      this.editor.refused.emit('Clip a channel to a wire first. Press “Clip on”, then click the wire.');
      return;
    }
    for (const c of CHANNELS) {
      const r = this.readings[c - 1];
      if (r) this.setups[c - 1] = autoChannel(r, VOLTS);
    }
    const r = this.readings[channel - 1]!;
    this.showVolts();
    if (r.tooFast && tries > 0) {
      // Its frequency can only be read on a faster screen, so go there first and look again when that is full.
      this.setTime(TIMES.findLast((t) => t <= this.time / AUTO_FASTER) ?? TIMES[0]!, null);
      this.again = setTimeout(() => this.live.frame?.scope && this.auto(tries - 1), EVERY + Math.min(3000, (1000 * this.time * COLUMNS) / this.live.speed));
      return;
    }
    if (r.hertz) this.setTime(autoTime(r.hertz, TIMES), { channel, level: Number(((r.min + r.max) / 2).toPrecision(2)), slope: 'rise' });
    else this.setTime(this.time, null);
  }

  private card(channel: Channel, commands: Commands) {
    const at = channel - 1;
    const volts = h('select', { class: 'field', 'aria-label': `Channel ${channel}, volts for each square`, onchange: () => this.setup(at, { voltsPerDivision: Number(volts.value) }) }, ...options(VOLTS, 'V'));
    const clip = commands.button(`clip-${channel}`, { class: 'button small clip' });
    const clipText = clip.querySelector('span')!;
    const off = h(
      'button',
      { type: 'button', class: 'button small bare', title: `Take channel ${channel} off`, 'aria-label': `Take channel ${channel} off`, onclick: () => this.editor.setProbe(channel, null) },
      icon('close'),
    );
    const shift = (by: number, name: 'up' | 'down'): HTMLElement =>
      h('button', { type: 'button', class: 'button small bare', title: `Move channel ${channel} ${name}`, 'aria-label': `Move channel ${channel} ${name}`, onclick: () => this.setup(at, { position: this.setups[at]!.position + by }) }, icon(name));
    const cells: Record<string, HTMLElement> = {};
    const list = [['min', 'Lowest'], ['max', 'Highest'], ['peak', 'Peak to peak'], ['average', 'Average'], ['hertz', 'Frequency']].map(([key, label]) =>
      h('div', {}, h('dt', {}, label), (cells[key!] = h('dd', { 'data-reading': key }, '—'))),
    );
    const el = h(
      'section',
      { class: `channel channel-${channel}`, 'aria-label': `Channel ${channel}` },
      h('div', { class: 'channel-head' }, h('strong', { class: 'badge' }, String(channel)), clip, off, h('span', { class: 'gap' }), h('label', { class: 'inline' }, 'V/div', volts), shift(0.5, 'up'), shift(-0.5, 'down')),
      h('dl', { class: 'figures' }, ...list),
    );
    return { el, parts: { clip, clipText, off, volts, cells } };
  }

  private setup(at: number, change: Partial<ChannelSetup>): void {
    this.setups[at] = { ...this.setups[at]!, ...change };
    this.redraw();
  }

  private setTrigger(): void {
    const parsed = parseValue(this.level.value, 'V');
    attr(this.level, 'aria-invalid', parsed.ok ? null : 'true');
    if (!parsed.ok) {
      this.editor.refused.emit(parsed.text);
      return;
    }
    const [channel, slope] = this.triggerSelect.value.split(' ');
    this.trigger = channel ? { channel: channel === '2' ? 2 : 1, slope: slope === 'fall' ? 'fall' : 'rise', level: parsed.value } : null;
    this.tellSimulator();
  }

  private tellSimulator(): void {
    this.live.setScope({ window: this.time * COLUMNS, trigger: this.trigger });
    this.redraw();
  }

  private showVolts(): void {
    this.cards.forEach((c, i) => (c.volts.value = String(this.setups[i]!.voltsPerDivision)));
  }

  private showClips(): void {
    const { circuit, defOf } = this.editor;
    const { mode } = this.tools;
    CHANNELS.forEach((channel, i) => {
      const card = this.cards[i]!;
      const probe = [...circuit.probes.values()].find((p) => p.channel === channel);
      const waiting = mode.kind === 'probe' && mode.channel === channel;
      setText(card.clipText, waiting ? 'Click a wire or pin…' : probe ? `On ${endName(circuit, defOf, probe.at)}` : 'Clip on…');
      attr(card.clip, 'aria-label', waiting ? `Channel ${channel}: click a wire or pin` : probe ? `Channel ${channel} is on ${endName(circuit, defOf, probe.at)}. Move it` : `Clip channel ${channel} on`);
      attr(card.off, 'hidden', !probe);
    });
  }

  private readonly redraw = (): void => soon(this.draw);

  private takeReadings(): void {
    const scope = this.live.frame?.scope;
    this.readings = [0, 1].map((i) => (scope ? measure(scope.channels[i]!, scope.step) : null)) as [Reading | null, Reading | null];
  }

  private readonly draw = (): void => {
    const { clientWidth: w, clientHeight: hgt } = this.canvas;
    if (!w || !hgt) return;
    const ratio = devicePixelRatio;
    if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(hgt * ratio)) [this.canvas.width, this.canvas.height] = [Math.round(w * ratio), Math.round(hgt * ratio)];
    const g = this.canvas.getContext('2d', { alpha: false })!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const { frame } = this.live;
    const clipped = this.editor.circuit.probes.size > 0;
    const message = !clipped ? 'Clip a channel to a wire to see its voltage here' : !this.live.on ? 'Switch the power on to measure' : '';
    drawScreen(g, w, hgt, frame?.scope ?? null, { channels: this.setups, window: this.time * COLUMNS, trigger: this.trigger }, colours(), message);
    this.drewTrace = Boolean(frame?.scope);
    const now = performance.now();
    if (frame && now - this.lastReading < EVERY) return;
    this.lastReading = now;
    this.takeReadings();
    this.cards.forEach(({ cells }, i) => {
      const r = this.readings[i];
      for (const key of ['min', 'max', 'peak', 'average'] as const) setText(cells[key]!, reading(r?.[key] ?? NaN, 'V'));
      setText(cells.hertz!, r?.hertz ? reading(r.hertz, 'Hz') : r?.tooFast ? 'Too fast' : '—');
      attr(cells.hertz!, 'title', r?.tooFast ? 'Choose a shorter Time/div, or press Auto' : null);
    });
  };
}

// The card for what is picked: its values and what it measures now, its pins, and its data sheet with where our facts come from.
import type { Fact, Part, PartDef, PinDef, PropDef, PropValue, Trust } from '@anu/contract';
import { propOf } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { joinedTo, listWords, pinsByNet, shortPin } from '../logic/describe.ts';
import { meterReading, reading } from '../logic/values.ts';
import { numberField } from './number-field.ts';

const TRUST: Readonly<Record<Trust, readonly [short: string, long: string]>> = {
  'model-only': ['Not checked yet', 'It follows a calculation. Nobody has compared it with a real part, so use the numbers as a guide.'],
  checked: ['Checked', 'It was checked against a formula or a trusted simulator.'],
  'compared-with-real-part': ['Compared with a real part', 'Its behaviour was measured on a real part and matches.'],
};

const ROLES: Readonly<Record<NonNullable<PinDef['role']>, string>> = { power: 'Power', ground: 'Ground', input: 'Input', output: 'Output', both: 'In or out', passive: 'Passive', none: 'Not used' };

/** The headings of a data sheet, in this order. */
const FACT_GROUPS: readonly (readonly [Fact['group'], string])[] = [
  [undefined, 'What it is'],
  ['electrical', 'Electrical'],
  ['limits', 'Limits: never go past these'],
  ['timing', 'Timing'],
  ['package', 'Package'],
];

const TABS = [
  ['values', 'Values'],
  ['pins', 'Pins'],
  ['sheet', 'Datasheet'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Live numbers change this often. Faster cannot be read. */
const EVERY = 120;

export class Inspector {
  readonly el: HTMLElement;
  private readonly body: HTMLElement;
  private readonly editor: Editor;
  private readonly live: Live;
  private readonly commands: Commands;
  /** What the panel is built for. It is only built again when this changes, never while a value is typed. */
  private builtFor = '';
  private refreshValues: () => void = () => {};
  private refreshLive: () => void = () => {};
  private lastLive = 0;
  private late: ReturnType<typeof setTimeout> | undefined;
  /** The tab that was open last, also for the next part. */
  private tab: Tab = 'values';
  /** Folded to its title, to see what lies under it. */
  private folded = false;
  private readonly showInLibrary: (type: string) => void;

  constructor(editor: Editor, live: Live, commands: Commands, showInLibrary: (type: string) => void) {
    this.editor = editor;
    this.live = live;
    this.commands = commands;
    this.showInLibrary = showInLibrary;
    this.body = h('div', { class: 'scroll' });
    this.el = h('aside', { class: 'inspector', 'aria-label': 'Details', hidden: true }, this.body);
    const update = (): void => soon(this.update);
    editor.changed.on(update);
    editor.pickedChanged.on(update);
    live.changed.on(() => this.liveUpdate());
    this.update();
  }

  private readonly update = (): void => {
    const { circuit, picked, onlyPart } = this.editor;
    const [first] = picked;
    const part = onlyPart === undefined ? undefined : circuit.parts.get(onlyPart);
    const wire = picked.size === 1 && first !== undefined && (circuit.wires.has(first) || circuit.junctions.has(first)) ? first : undefined;
    const key = part ? `part ${part.id} ${part.type}` : wire ? `wire ${wire}` : picked.size ? 'many' : 'none';
    if (key !== this.builtFor) {
      this.builtFor = key;
      this.refreshValues = this.refreshLive = () => {};
      this.body.replaceChildren(...(part ? this.forPart(part) : wire ? this.forWire(wire) : picked.size ? this.forMany() : []));
      this.body.scrollTop = 0;
      // Nothing picked: no card, and the whole drawing is free.
      attr(this.el, 'hidden', picked.size === 0);
    }
    this.refreshValues();
    this.refreshLive();
  };

  private liveUpdate(): void {
    const wait = this.lastLive + EVERY - performance.now();
    clearTimeout(this.late);
    if (wait > 0) {
      this.late = setTimeout(() => this.liveUpdate(), wait);
      return;
    }
    this.lastLive = performance.now();
    this.refreshLive();
  }

  private forPart(start: Part): Node[] {
    const { editor } = this;
    const { id } = start;
    const def = editor.defOf(start.type);
    const now = (): Part => editor.circuit.parts.get(id) ?? start;
    if (!def) return [this.head(h('h2', {}, start.label), 'This version of Anu does not know this part. It is kept in the project, but it does nothing.'), this.buttons()];

    const name = h('input', { class: 'field', id: 'part-name', value: start.label, maxlength: 40, autocomplete: 'off', spellcheck: 'false' });
    const rename = (): void => {
      if (name.value.trim() !== now().label && !editor.run('Rename', { do: 'set-label', part: id, label: name.value })) name.value = now().label;
    };
    name.addEventListener('blur', rename);
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') rename();
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      name.value = now().label;
      name.select();
    });

    const fields = def.props.map((prop) => propField(prop, propOf(def, start.props, prop.key)!, (value) => editor.run(`Change ${prop.label.toLowerCase()}`, { do: 'set-prop', part: id, key: prop.key, value }) !== null));
    const measured = this.readings(def, id);
    const pins = this.pinTable(def, id);

    const label = h('span', { class: 'card-label' });
    this.refreshValues = () => {
      const part = now();
      if (document.activeElement !== name) name.value = part.label;
      setText(label, part.label);
      def.props.forEach((prop, i) => fields[i]!.set(propOf(def, part.props, prop.key)!));
      pins.joined();
    };
    this.refreshLive = () => {
      measured.show();
      pins.show();
    };
    const panes: Readonly<Record<Tab, HTMLElement>> = {
      values: h('div', { class: 'card-pane' }, h('div', { class: 'stack' }, h('label', { for: 'part-name' }, 'Name'), name), ...fields.map((f) => f.el), measured.el, this.buttons()),
      pins: h('div', { class: 'card-pane' }, pins.el),
      sheet: h('div', { class: 'card-pane' }, ...this.sheet(def)),
    };
    return [this.head(h('h2', {}, label, ` · ${def.name}`), def.about), this.tabs(panes)];
  }

  /** The name of what is picked, one line about it, and a way to put the card away. */
  private head(title: HTMLElement, about: string): HTMLElement {
    const fold = h('button', { type: 'button', class: 'button small bare', onclick: () => show(!this.folded) });
    const show = (folded: boolean): void => {
      this.folded = folded;
      attr(this.el, 'data-folded', folded);
      attr(fold, 'aria-expanded', String(!folded));
      attr(fold, 'aria-label', folded ? 'Open the card' : 'Fold the card to its title');
      attr(fold, 'title', folded ? 'Open the card' : 'Fold the card to its title');
      fold.replaceChildren(icon(folded ? 'up' : 'down'));
    };
    show(this.folded);
    const close = h('button', { type: 'button', class: 'button small bare', 'aria-label': 'Close the card', title: 'Close the card (Esc)', onclick: () => this.editor.pick([]) }, icon('close'));
    return h('header', { class: 'card-head' }, h('div', {}, title, h('p', { class: 'soft' }, about)), fold, close);
  }

  private tabs(panes: Readonly<Record<Tab, HTMLElement>>): HTMLElement {
    const buttons = TABS.map(([id, text]) => h('button', { type: 'button', class: 'segment', role: 'tab', id: `card-tab-${id}`, 'data-card': id, 'aria-controls': `card-${id}`, onclick: () => show(id) }, text));
    const show = (now: Tab): void => {
      this.tab = now;
      TABS.forEach(([id], i) => {
        const button = buttons[i]!;
        attr(button, 'aria-selected', String(id === now));
        button.tabIndex = id === now ? 0 : -1;
        attr(panes[id], 'hidden', id !== now);
      });
    };
    for (const [id] of TABS) {
      attr(panes[id], 'role', 'tabpanel');
      attr(panes[id], 'id', `card-${id}`);
      attr(panes[id], 'aria-labelledby', `card-tab-${id}`);
    }
    const list = h('div', { class: 'segments card-tabs', role: 'tablist', 'aria-label': 'About this part' }, ...buttons);
    list.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const next = (TABS.findIndex(([id]) => id === this.tab) + step + TABS.length) % TABS.length;
      show(TABS[next]![0]);
      buttons[next]!.focus();
    });
    show(this.tab);
    return h('div', { class: 'card-body' }, list, ...TABS.map(([id]) => panes[id]));
  }

  /** The data sheet in our own words: the facts under their headings, how far we checked the part, and where it all comes from. */
  private sheet(def: PartDef): HTMLElement[] {
    const facts = def.facts ?? [];
    const groups = FACT_GROUPS.flatMap(([group, title]) => {
      const rows = facts.filter((f) => f.group === group);
      if (!rows.length) return [];
      return [
        h('h3', {}, title),
        h('dl', { class: `facts${group === 'limits' ? ' limits' : ''}` }, ...rows.map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value, def.sources[f.source] && h('sup', { title: def.sources[f.source]?.title }, String(f.source + 1)))))),
      ];
    });
    const [trust, why] = TRUST[def.trust];
    return [
      ...(groups.length ? groups : [h('p', { class: 'soft' }, 'We have not written down this part’s data sheet yet.')]),
      h('h3', {}, 'How sure are we?'),
      h('p', {}, h('strong', { class: `trust ${def.trust}` }, trust), ` ${why}`),
      h('h3', {}, 'Where this comes from'),
      h('ol', { class: 'sources' }, ...def.sources.map((s) => h('li', {}, h('span', { class: 'soft' }, `${s.for[0]?.toUpperCase()}${s.for.slice(1)}: `), s.title, s.url && h('span', { class: 'url' }, s.url)))),
      ...(def.page ? [h('h3', {}, 'The maker’s own page'), h('p', { class: 'url' }, def.page)] : []),
      h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'button small', 'data-card': 'library', onclick: () => this.showInLibrary(def.type) }, icon('library'), h('span', {}, 'Show in Library'))),
    ];
  }

  /** Volts across, current and power. */
  private readings(def: PartDef, id: string): { el: HTMLElement; show(): void } {
    const { live } = this;
    const [first, second] = def.pins;
    const cells: { value: HTMLElement; read(): string }[] = [];
    const row = (label: string, read: () => string, name: string): HTMLElement => {
      const value = h('dd', { 'data-reading': name });
      cells.push({ value, read });
      return h('div', {}, h('dt', {}, label), value);
    };
    const power = (): number => def.pins.reduce((sum, p) => sum + live.volts({ part: id, pin: p.id }) * live.amps(id, p.id), 0);
    const known = (mean: number, now: number): number => (Number.isNaN(mean) ? now : mean);
    const rows: HTMLElement[] = [];
    if (first && second && def.pins.length === 2) {
      // As a meter would show them: the average over the last cycles, and for a wave the RMS value too.
      rows.push(row('Voltage across', () => meterReading(known(live.meter(id, 'meanVolts'), live.volts({ part: id, pin: first.id }) - live.volts({ part: id, pin: second.id })), live.meter(id, 'rmsVolts'), 'V'), 'volts'));
      rows.push(row('Current', () => meterReading(Math.abs(known(live.meter(id, 'meanAmps'), live.amps(id, first.id))), live.meter(id, 'rmsAmps'), 'A'), 'amps'));
    }
    if (def.pins.length > 1) {
      const label = h('dt', {}, 'Power');
      const value = h('dd', { 'data-reading': 'watts' });
      cells.push({
        value,
        read: () => {
          // The average too: at one moment an LED that is dimmed by switching takes all or nothing.
          const watts = known(live.meter(id, 'meanWatts'), power());
          setText(label, watts < -1e-9 ? 'Power it gives' : 'Power it uses');
          return reading(Math.abs(watts), 'W');
        },
      });
      rows.push(h('div', {}, label, value));
    }
    if (def.props.some((p) => p.key === 'colour')) rows.push(row('Brightness', () => `${Math.round(live.glow(id) * 100)}%`, 'glow'));
    const off = h('p', { class: 'soft' }, 'Switch the power on to measure.');
    const list = h('dl', { class: 'readings', 'aria-label': 'Measured now' }, ...rows);
    return {
      el: rows.length ? h('section', { class: 'measured' }, h('h3', {}, 'Measured now'), list, off) : h('div', { hidden: true }),
      show: () => {
        const ready = live.frame !== null;
        attr(list, 'hidden', !ready);
        attr(off, 'hidden', ready);
        if (!ready) return;
        for (const c of cells) {
          const text = c.read();
          setText(c.value, text);
          // Two numbers in a row are set smaller, so that they stay on one line.
          c.value.classList.toggle('two', text.includes(' · '));
        }
      },
    };
  }

  private pinTable(def: PartDef, id: string): { el: HTMLElement; joined(): void; show(): void } {
    const { editor, live } = this;
    const rows = def.pins.map((pin) => {
      const [to, volts, amps] = [h('td', {}), h('td', { class: 'figure' }), h('td', { class: 'figure' })];
      // "Passive" says nothing a beginner needs: a resistor's ends are just its ends.
      const what = [pin.role && pin.role !== 'passive' && h('span', { class: `role ${pin.role}` }, ROLES[pin.role]), pin.about && h('span', { class: 'soft pin-about' }, pin.about)];
      return { pin, to, volts, amps, el: h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'pin-name' }, pin.name), ...what), to, volts, amps) };
    });
    const table = h('table', { class: 'pins' }, h('thead', {}, h('tr', {}, ...['Pin', 'Joined to', 'Volts', 'Current'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...rows.map((r) => r.el)));
    return {
      el: table,
      joined: () => {
        const pins = pinsByNet(editor.circuit, editor.defOf, live.nets);
        for (const r of rows) setText(r.to, listWords(joinedTo(editor.circuit, editor.defOf, live.nets, { part: id, pin: r.pin.id }, pins)) || 'nothing');
      },
      show: () => {
        attr(table, 'data-live', live.frame !== null);
        if (!live.frame) return;
        for (const r of rows) {
          setText(r.volts, reading(live.volts({ part: id, pin: r.pin.id }), 'V'));
          setText(r.amps, reading(live.amps(id, r.pin.id), 'A'));
        }
      },
    };
  }

  private forWire(id: string): Node[] {
    const { editor, live } = this;
    const end = () => {
      const wire = editor.circuit.wires.get(id);
      return wire ? wire.a : { junction: id };
    };
    const isWire = editor.circuit.wires.has(id);
    const [volts, amps] = [h('dd', { 'data-reading': 'volts' }), h('dd', { 'data-reading': 'amps' })];
    const list = h('dl', { class: 'readings', 'aria-label': 'Measured now' }, h('div', {}, h('dt', {}, 'Voltage against ground'), volts), isWire && h('div', {}, h('dt', {}, 'Current'), amps));
    const off = h('p', { class: 'soft' }, 'Switch the power on to measure.');
    const joined = h('ul', { class: 'plain' });
    this.refreshValues = () => {
      const { circuit, defOf } = editor;
      const net = live.nets.of(end());
      const pins = net === undefined ? [] : (pinsByNet(circuit, defOf, live.nets).get(net) ?? []);
      joined.replaceChildren(
        ...pins.map((p) => {
          const part = 'part' in p ? circuit.parts.get(p.part) : undefined;
          return h('li', {}, part ? `${part.label} ${shortPin(defOf(part.type), 'pin' in p ? p.pin : '')}` : '');
        }),
      );
      if (!pins.length) joined.append(h('li', {}, 'Nothing yet'));
    };
    this.refreshLive = () => {
      attr(list, 'hidden', !live.frame);
      attr(off, 'hidden', live.frame !== null);
      setText(volts, reading(live.volts(end()), 'V'));
      const now = Math.abs(live.wireAmps(id));
      setText(amps, Number.isNaN(now) ? 'Not known here' : reading(now, 'A'));
    };
    return [
      this.head(h('h2', {}, isWire ? 'Wire' : 'Connection'), isWire ? 'Drag a straight piece to push it sideways.' : 'Wires meet or end here.'),
      h('section', { class: 'measured' }, h('h3', {}, 'Measured now'), list, off),
      h('h3', {}, 'Joins these pins'),
      joined,
      this.buttons(true),
    ];
  }

  private forMany(): Node[] {
    const count = h('p', {});
    this.refreshValues = () => {
      const { circuit, picked } = this.editor;
      const ids = [...picked];
      const say = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
      setText(count, `${say(ids.filter((id) => circuit.parts.has(id)).length, 'part')} and ${say(ids.filter((id) => circuit.wires.has(id)).length, 'wire')}.`);
    };
    return [this.head(h('h2', {}, 'Several things picked'), 'Move, turn or delete them together.'), count, this.buttons()];
  }

  private buttons(wire = false): HTMLElement {
    const ids = wire ? ['delete'] : ['turn', 'mirror', 'duplicate', 'delete'];
    return h('div', { class: 'buttons' }, ...ids.map((id) => this.commands.button(id, { class: 'button small' })));
  }
}

interface PropControl {
  readonly el: HTMLElement;
  set(value: PropValue): void;
}

function propField(prop: PropDef, value: PropValue, change: (value: PropValue) => boolean): PropControl {
  if (prop.kind === 'number') {
    const field = numberField(prop, Number(value), change);
    return { el: field.el, set: (v) => field.set(Number(v)) };
  }
  const id = `prop-${prop.key}`;
  if (prop.kind === 'choice') {
    const select = h('select', { id, class: 'field', onchange: () => change(select.value) }, ...prop.options.map((o) => h('option', { value: o.value }, o.label)));
    select.value = String(value);
    return { el: h('div', { class: 'stack' }, h('label', { for: id }, prop.label), select), set: (v) => (select.value = String(v)) };
  }
  const box = h('input', { type: 'checkbox', id, onchange: () => change(box.checked) });
  box.checked = value === true;
  return { el: h('label', { class: 'check', for: id }, box, prop.label), set: (v) => (box.checked = v === true) };
}

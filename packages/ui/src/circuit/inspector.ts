// Everything about what is picked: its name and values, what it is doing now, and where our facts about it come from.
import type { Part, PartDef, PropDef, PropValue, Trust } from '@anu/contract';
import { propOf } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { joinedTo, listWords, pinsByNet, shortPin } from '../logic/describe.ts';
import { meterReading, reading } from '../logic/values.ts';
import { numberField } from './number-field.ts';
import { symbolPicture } from './symbol.ts';

const TRUST: Readonly<Record<Trust, readonly [short: string, long: string]>> = {
  'model-only': ['Not checked yet', 'It follows a calculation. Nobody has compared it with a real part, so use the numbers as a guide.'],
  checked: ['Checked', 'It was checked against a formula or a trusted simulator.'],
  'compared-with-real-part': ['Compared with a real part', 'Its behaviour was measured on a real part and matches.'],
};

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

  constructor(editor: Editor, live: Live, commands: Commands) {
    this.editor = editor;
    this.live = live;
    this.commands = commands;
    this.body = h('div', { class: 'scroll' });
    this.el = h('aside', { class: 'inspector', 'aria-label': 'Details' }, this.body);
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
      this.body.replaceChildren(...(part ? this.forPart(part) : wire ? this.forWire(wire) : picked.size ? this.forMany() : this.forNothing()));
      this.body.scrollTop = 0;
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
    if (!def) return [h('h2', {}, start.label), h('p', {}, 'This version of Anu does not know this part. It is kept in the project, but it does nothing.'), this.buttons()];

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

    this.refreshValues = () => {
      const part = now();
      if (document.activeElement !== name) name.value = part.label;
      def.props.forEach((prop, i) => fields[i]!.set(propOf(def, part.props, prop.key)!));
      pins.joined();
    };
    this.refreshLive = () => {
      measured.show();
      pins.show();
    };
    const [trust, why] = TRUST[def.trust];
    return [
      h('div', { class: 'part-head' }, symbolPicture(def), h('div', {}, h('h2', {}, def.name), h('p', { class: 'soft' }, def.about))),
      h('div', { class: 'stack' }, h('label', { for: 'part-name' }, 'Name'), name),
      ...fields.map((f) => f.el),
      measured.el,
      this.buttons(),
      h('h3', {}, def.pins.length === 1 ? 'Pin' : 'Pins'),
      pins.el,
      h('h3', {}, 'How sure are we?'),
      h('p', {}, h('strong', { class: `trust ${def.trust}` }, trust), ` ${why}`),
      h('h3', {}, 'Where this comes from'),
      h('ul', { class: 'plain sources' }, ...def.sources.map((s) => h('li', {}, h('span', { class: 'soft' }, `${s.for[0]?.toUpperCase()}${s.for.slice(1)}: `), s.title, s.url && h('span', { class: 'url' }, s.url)))),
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
      return { pin, to, volts, amps, el: h('tr', {}, h('th', { scope: 'row' }, pin.name), to, volts, amps) };
    });
    const table = h('table', { class: 'pins' }, h('thead', {}, h('tr', {}, ...['Pin', 'Joined to', 'Volts', 'Current in'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...rows.map((r) => r.el)));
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
      h('h2', {}, isWire ? 'Wire' : 'Connection'),
      h('p', { class: 'soft' }, isWire ? 'Drag a straight piece to push it sideways.' : 'Wires meet or end here.'),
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
    return [h('h2', {}, 'Several things picked'), count, this.buttons()];
  }

  private forNothing(): Node[] {
    const tips = [
      ['Pick', 'Click a part to see and change its values.'],
      ['Wire', 'Drag from one pin to another. Click empty paper for a corner.'],
      ['Move the page', 'Hold Space and drag, or scroll with two fingers.'],
      ['Zoom', 'Turn the mouse wheel.'],
      ['Find anything', 'Press Ctrl+K.'],
    ];
    return [h('h2', {}, 'Nothing picked'), h('dl', { class: 'tips' }, ...tips.map(([name, text]) => h('div', {}, h('dt', {}, name), h('dd', {}, text)))), h('div', { class: 'buttons' }, this.commands.button('shortcuts', { label: 'All shortcuts', class: 'button small' }))];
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

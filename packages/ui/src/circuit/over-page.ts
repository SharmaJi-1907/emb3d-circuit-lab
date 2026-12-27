// The small things that float over the page: volts beside the pointer, the colour legend, what to do next,
// and a slider for a slider part.
import type { PartDef } from '@anu/contract';
import { propOf } from '@anu/contract';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { formatValue, reading } from '../logic/values.ts';
import { LEGEND, type CanvasView } from './canvas-view.ts';
import type { Mode, Tools } from './tools.ts';

const USE: Readonly<Record<NonNullable<PartDef['control']>, string>> = { push: 'Hold to press', toggle: 'Click to switch', slide: 'Click to turn' };

/** Volts and amps of the wire or pin under the pointer, or what a new wire would be joined to. */
export function pointerNote(view: CanvasView, tools: Tools, live: Live, editor: Editor): HTMLElement {
  const el = h('div', { class: 'pointer-note', hidden: true });
  const words = (): string => {
    const { mode, hover } = tools;
    if (mode.kind === 'wire' || mode.kind === 'probe') {
      if (!mode.end || mode.end.on === 'paper') return '';
      const name = tools.nameOf(mode.end);
      if (mode.kind === 'probe') return `Clip on ${name}`;
      return mode.start ? `Join to ${name}` : `Start at ${name}`;
    }
    if (mode.kind === 'place' || mode.kind === 'move') return mode.joins.length ? 'Will be joined here' : '';
    if (mode.kind !== 'idle' || !hover) return '';
    if (hover.on === 'part') {
      const type = editor.circuit.parts.get(hover.id)?.type;
      const control = live.on && type !== undefined ? editor.defOf(type)?.control : undefined;
      return control ? USE[control] : '';
    }
    const end = hover.on === 'pin' ? { part: hover.part, pin: hover.pin } : hover.on === 'junction' ? { junction: hover.id } : editor.circuit.wires.get(hover.id)?.a;
    const name = hover.on === 'pin' ? tools.nameOf({ target: { part: hover.part, pin: hover.pin }, at: hover.at, on: 'pin' }) : '';
    if (!live.frame || !end) return name;
    const volts = live.volts(end);
    const amps = hover.on === 'wire' ? Math.abs(live.wireAmps(hover.id)) : NaN;
    return [name, Number.isNaN(volts) ? 'No fixed voltage' : reading(volts, 'V'), !Number.isNaN(amps) && reading(amps, 'A')].filter(Boolean).join(' · ');
  };
  const update = (): void => {
    const at = tools.pointer ?? tools.cursor;
    const text = at ? words() : '';
    attr(el, 'hidden', !text);
    if (!text || !at) return;
    setText(el, text);
    const p = view.toArea(at);
    // Beside the pointer, but never outside the drawing area.
    const room = view.el.clientWidth - el.offsetWidth - 8;
    el.style.transform = `translate(${Math.round(Math.max(8, Math.min(room, p.x + 16)))}px, ${Math.round(p.y > 60 ? p.y - 42 : p.y + 24)}px)`;
  };
  tools.changed.on(() => soon(update));
  live.changed.on(() => soon(update));
  return el;
}

/** What the colours mean, with the numbers at both ends. */
export function legend(view: CanvasView, live: Live): HTMLElement {
  const [low, high] = [h('span'), h('span')];
  const el = h(
    'div',
    { class: 'legend', hidden: true, role: 'note', 'aria-label': 'What the colours mean' },
    h('div', { class: 'legend-numbers' }, low, h('span', { class: 'legend-bar' }), high),
    h('span', {}, 'Dots: current'),
    h('span', {}, 'Dashed: no fixed voltage'),
  );
  const update = (): void => {
    attr(el, 'hidden', !live.frame);
    setText(low, formatValue(-view.art.top, 'V').replace('-', '\u2212'));
    setText(high, `+${formatValue(view.art.top, 'V')}`);
  };
  // After the picture, which is what works out the scale.
  live.changed.on(() => soon(update, 'done'));
  return el;
}

const HINTS: Readonly<Record<Exclude<Mode['kind'], 'wire' | 'idle'>, string>> = {
  place: 'Click to put it down. R turns it, M mirrors it, Esc stops.',
  probe: 'Click a wire or a pin to measure there. Esc stops.',
  move: 'Let go to put it down. Esc puts it back.',
  push: 'Let go to keep it. Esc puts it back.',
  band: 'Everything fully inside is picked.',
  pan: 'Moving the page.',
};

/** One line that says what a click does now. */
export function hint(tools: Tools): HTMLElement {
  const el = h('p', { class: 'hint', hidden: true });
  tools.changed.on(() => {
    const { mode } = tools;
    const text =
      mode.kind === 'idle' ? ''
      : mode.kind !== 'wire' ? HINTS[mode.kind]
      : !mode.start ? 'Click a pin, a wire or empty paper to start a wire. Esc stops.'
      : mode.dragged ? 'Let go on a pin or a wire to join it.'
      : 'Click a pin or a wire to join it, or paper for a corner. Click twice to end on paper.';
    attr(el, 'hidden', !text);
    setText(el, text);
  });
  return el;
}

/** Light doubles many times between dusk and noon, so its slider goes by how many times brighter and not by lux. */
const curved = (unit: string): boolean => unit === 'lux';
const shareOf = (v: number, { min, max, unit }: { min: number; max: number; unit: string }): number =>
  curved(unit) ? Math.log1p(v - min) / Math.log1p(max - min) : (v - min) / (max - min);
const valueAt = (share: number, { min, max, unit }: { min: number; max: number; unit: string }): number =>
  curved(unit) ? min + Math.expm1(share * Math.log1p(max - min)) : min + share * (max - min);

/** A slider beside a slider part. */
export function sliderPopup(view: CanvasView, tools: Tools, editor: Editor): HTMLElement {
  let part = '';
  let gesture = '';
  const range = h('input', { type: 'range', class: 'range', min: 0, max: 1000 });
  const value = h('output', {});
  const name = h('span');
  const close = (): void => {
    if (el.hidden) return;
    const focused = el.contains(document.activeElement);
    attr(el, 'hidden', true);
    if (focused) view.surface.focus({ preventScroll: true });
  };
  const el = h('div', { class: 'slider-popup', hidden: true, role: 'group' }, h('label', { class: 'stack' }, name, range), value, h('button', { type: 'button', class: 'button small bare', 'aria-label': 'Close', onclick: close }, icon('close')));
  const what = () => {
    const item = editor.circuit.parts.get(part);
    const def = item && editor.defOf(item.type);
    const prop = def?.props.find((p) => p.key === def.controls);
    return item && def && prop?.kind === 'number' ? { item, def, prop } : undefined;
  };
  const update = (): void => {
    if (el.hidden) return;
    const w = what();
    if (!w || !editor.picked.has(part)) return close();
    const now = Number(propOf(w.def, w.item.props, w.prop.key));
    setText(name, `${w.item.label}: ${w.prop.label}`);
    range.value = String(Math.round(shareOf(now, w.prop) * 1000));
    setText(value, formatValue(now, w.prop.unit));
  };
  range.addEventListener('input', () => {
    const w = what();
    if (!w) return;
    const exact = valueAt(Number(range.value) / 1000, w.prop);
    editor.operate(part, Number(exact.toPrecision(4)), gesture);
  });
  range.addEventListener('change', () => (gesture = editor.gesture('slide')));
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  });
  /** Under the part, or above it when there is no room: never over the thing it moves. */
  const place = (): void => {
    const w = what();
    if (el.hidden || !w) return;
    const box = tools.scene.parts.find((p) => p.part.id === part)?.box ?? { left: w.item.x, right: w.item.x, top: w.item.y, bottom: w.item.y };
    const [above, below] = [view.toArea({ x: (box.left + box.right) / 2, y: box.top }), view.toArea({ x: (box.left + box.right) / 2, y: box.bottom })];
    const [wide, high] = [el.offsetWidth, el.offsetHeight];
    const y = below.y + 1.6 * view.scale + high < view.el.clientHeight - LEGEND - 12 ? below.y + 1.6 * view.scale : above.y - 1.6 * view.scale - high;
    el.style.transform = `translate(${Math.round(Math.max(8, Math.min(view.el.clientWidth - wide - 8, below.x - wide / 2)))}px, ${Math.round(Math.max(8, y))}px)`;
  };
  tools.slide.on((id) => {
    part = id;
    gesture = editor.gesture('slide');
    const w = what();
    if (!w) return;
    attr(el, 'hidden', false);
    place();
    update();
    range.focus();
  });
  editor.changed.on(update);
  editor.pickedChanged.on(update);
  view.moved.on(place);
  return el;
}

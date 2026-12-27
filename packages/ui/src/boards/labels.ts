// The names round a model: where each stands so that all can be read. The places are worked out on the screen, in dots.
import { attr, h, svg } from '../core/dom.ts';
import type { ItemPin } from './items.ts';

export interface LabelAsk {
  readonly id: string;
  /** Where its pin is. */
  readonly x: number;
  readonly y: number;
  /** From there to where its name may begin. */
  readonly out: readonly [x: number, y: number];
  readonly size: readonly [width: number, height: number];
}
export interface LabelPlace {
  readonly left: number;
  readonly top: number;
}

/** The least there is between a pin and its name. */
const AWAY = 16;
/** A name that would have to go this many steps further out is left out: the line to its pin could not be followed. */
const TRIES = 5;

/**
 * A place for each name, or null where there is no room. Earlier ones choose first, so the most important come first.
 * A name that meets another goes further out.
 */
export function layLabels(asks: readonly LabelAsk[], room: readonly [width: number, height: number]): (LabelPlace | null)[] {
  const taken: (readonly [number, number, number, number])[] = [];
  return asks.map(({ x, y, out: [ox, oy], size: [w, high] }) => {
    const long = Math.hypot(ox, oy);
    // Pointing at the viewer: then down is as good as any.
    const [dx, dy] = long < 0.01 ? [0, 1] : [ox / long, oy / long];
    const beside = Math.abs(dx) > 0.5;
    for (let step = 0; step < TRIES; step++) {
      const away = Math.max(AWAY, long) + step * (beside ? w + 4 : high + 2);
      const [cx, cy] = [x + dx * away, y + dy * away];
      const left = beside ? (dx > 0 ? cx : cx - w) : cx - w / 2;
      const top = cy - high / 2;
      if (left < 2 || top < 2 || left + w > room[0] - 2 || top + high > room[1] - 2) continue;
      if (taken.some(([l, t, r, b]) => left < r + 2 && left + w > l - 2 && top < b + 1 && top + high > t - 1)) continue;
      taken.push([left, top, left + w, top + high]);
      return { left: Math.round(left), top: Math.round(top) };
    }
    return null;
  });
}

export interface Labels {
  readonly el: HTMLElement;
  show(pins: readonly ItemPin[]): void;
  mark(pin: string | null): void;
  point(pin: string | null): void;
  /** Puts every name in its place. `asks`: the pins, the most important first. */
  place(asks: readonly Omit<LabelAsk, 'size'>[], room: readonly [number, number]): void;
}

/** They repeat what the table of pins says, so a screen reader is not told them twice. */
export function makeLabels(events: { over(pin: string | null): void; pick(pin: string): void }): Labels {
  const lines = svg('path', { class: 'pin-lines' });
  const el = h('div', { class: 'pin-labels', 'aria-hidden': 'true' }, svg('svg', {}, lines));
  let made = new Map<string, { el: HTMLElement; size: readonly [number, number] | null }>();
  const set = (name: string, pin: string | null): void => {
    for (const [id, label] of made) attr(label.el, name, id === pin ? 'true' : null);
  };
  return {
    el,
    show(pins) {
      for (const { el: old } of made.values()) old.remove();
      made = new Map(
        pins.map((pin) => [
          pin.id,
          {
            size: null,
            el: h(
              'span',
              { class: 'pin-label', 'data-label': pin.id, 'data-kind': pin.kind, onclick: () => events.pick(pin.id), onpointerenter: () => events.over(pin.id), onpointerleave: () => events.over(null) },
              pin.number !== undefined && h('b', {}, String(pin.number)),
              pin.name,
            ),
          },
        ]),
      );
      el.append(...[...made.values()].map((label) => label.el));
    },
    mark: (pin) => set('data-marked', pin),
    point: (pin) => set('data-pointed', pin),
    place(asks, room) {
      const sized = asks.flatMap((ask): LabelAsk[] => {
        const label = made.get(ask.id);
        if (!label) return [];
        // Its size never changes, and asking for it is slow.
        label.size ??= [label.el.offsetWidth, label.el.offsetHeight];
        return [{ ...ask, size: label.size }];
      });
      const places = layLabels(sized, room);
      let path = '';
      sized.forEach(({ id, x, y, size: [w, high] }, i) => {
        const [label, at] = [made.get(id)!.el, places[i]];
        label.style.visibility = at ? 'visible' : 'hidden';
        if (!at) return;
        label.style.transform = `translate(${at.left}px, ${at.top}px)`;
        // To the middle of the side that is nearest to the pin.
        const [tx, ty] = [Math.min(at.left + w, Math.max(at.left, x)), Math.min(at.top + high, Math.max(at.top, y))];
        path += `M${x.toFixed(1)} ${y.toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}`;
      });
      lines.setAttribute('d', path);
    },
  };
}

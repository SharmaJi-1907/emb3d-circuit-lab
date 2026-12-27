// Diodes, LEDs and transistors.
import { ExtrudeGeometry, LatheGeometry, Shape, Vector2 } from 'three';
import { C, ledTint } from './colours.ts';
import { shared, UPRIGHT, type Ask, type Kit, type Maker, type Makers } from './kit.ts';

/** A standard 5 mm LED: the rim, the body and how high the lens is over its foot. Other sizes are this, scaled. */
const LED = { rim: 2.9, body: 2.5, tall: 8.6, rimHigh: 1 };

/** A diode lying between its legs, with a band at the end that is its cathode. */
const diode = (body: number, finish: 'gloss' | 'satin', band: number): Maker => (kit, ask) => {
  const k = kit.frame(0, 0, 0, ask.heading);
  const r = ask.wide / 2;
  const axis = Math.max(r + 0.3, ask.high - r);
  const [from, bend] = [ask.span / 2 - ask.long / 2, Math.min(0.7, axis * 0.5)];
  const lead = Math.min(0.4, r * 0.3);
  k.wire('metal', C.tin, [[0, -3, 0], [0, axis - bend, 0], [bend, axis, 0], [from + 0.3, axis, 0]], lead);
  k.wire('metal', C.tin, [[ask.span, -3, 0], [ask.span, axis - bend, 0], [ask.span - bend, axis, 0], [from + ask.long - 0.3, axis, 0]], lead);
  k.rod(finish, body, r, ask.long * 0.9, ask.span / 2, axis, 0, { along: 'x' });
  for (const end of [0.025, 0.975]) k.rod(finish, body, r * 0.72, ask.long * 0.05, from + ask.long * end, axis, 0, { along: 'x' });
  const cathodeFirst = /^k|cathode/.test(ask.legs[0]?.pin ?? '');
  k.rod(finish, band, r + 0.02, ask.long * 0.16, from + ask.long * (cathodeFirst ? 0.2 : 0.8), axis, 0, { along: 'x' });
  return { looks: [] };
};

/** The lens of an LED: a rim, a round body and a dome, standing on y = 0. */
const lens = (scale: number) =>
  shared(`led ${scale.toFixed(3)}`, () => {
    const { rim, body, tall, rimHigh } = LED;
    const points: [number, number][] = [[0, 0], [rim, 0], [rim, rimHigh], [body, rimHigh], [body, tall - body]];
    for (let i = 1; i <= 8; i++) points.push([body * Math.cos((i * Math.PI) / 16), tall - body + body * Math.sin((i * Math.PI) / 16)]);
    return new LatheGeometry(points.map(([x, y]) => new Vector2(x * scale, y * scale)), 28);
  });

/** The lens over the middle of the legs, and the metal that shows inside it. Answers where the lens stands. */
function ledBody(kit: Kit, ask: Ask): { scale: number; foot: number } {
  const scale = ask.long / (2 * LED.rim);
  const foot = Math.max(0.5, ask.high - LED.tall * scale);
  for (const leg of ask.legs) kit.leg(leg.x, leg.z, foot + 0.2, 0.26);
  // The cup that holds the crystal, and the post beside it: what is seen through the lens.
  const s = scale;
  kit.box('metal', C.tin, 1.5 * s, 2.4 * s, 0.4 * s, ask.cx + 0.55 * s, foot + 2.4 * s, ask.cz);
  kit.box('metal', C.tin, 0.5 * s, 2 * s, 0.4 * s, ask.cx - 0.85 * s, foot + 2.2 * s, ask.cz);
  return { scale, foot };
}

export const semiconductors: Makers = {
  'diode-glass': diode(C.glass, 'gloss', C.glassBand),
  'diode-do41': diode(C.epoxy, 'satin', C.diodeBand),

  /** A round LED. Its long leg, the anode, is the first one. */
  led(kit, ask) {
    const { scale, foot } = ledBody(kit, ask);
    const lamp = kit.lamp(lens(scale), ledTint(ask.text('colour', 'red')), ask.cx, foot, ask.cz, 20 * scale, [ask.cx, foot + 5 * scale, ask.cz]);
    return {
      looks: ['colour'],
      live: (state) => lamp.set(state.glow),
      change(next) {
        lamp.tint(ledTint(next.text('colour', 'red')));
        return true;
      },
    };
  },

  /** An LED with three colours in one clear lens. It shows the mix that `shown` gives: red, green, blue. */
  'led-rgb'(kit, ask) {
    const { scale, foot } = ledBody(kit, ask);
    const lamp = kit.lamp(lens(scale), C.ledClear, ask.cx, foot, ask.cz, 20 * scale, [ask.cx, foot + 5 * scale, ask.cz]);
    let seen = 0;
    return {
      looks: [],
      live(state) {
        const dots = state.shown?.dots;
        const r = dots?.[0] ?? 0;
        const g = dots?.[1] ?? 0;
        const b = dots?.[2] ?? 0;
        const most = Math.max(r, g, b);
        const mix = most ? (Math.round((r / most) * 255) << 16) | (Math.round((g / most) * 255) << 8) | Math.round((b / most) * 255) : 0;
        const next = mix * 256 + most;
        if (next === seen) return false;
        seen = next;
        // The body stays milky; only its light takes the colour.
        if (most) lamp.shine(mix);
        lamp.set(most / 255);
        return true;
      },
    };
  },

  /** A small transistor: a cylinder with one flat, printed face, which looks to the viewer. */
  to92(kit, ask) {
    const EDGE = 0.15;
    // The rounded edge is added around the outline that is drawn.
    const r = ask.long / 2 - EDGE;
    const tall = Math.min(ask.long, ask.high - 1.5);
    const foot = ask.high - tall;
    // From the middle of the round to the flat face.
    const flat = Math.min(r * 0.95, ask.wide - 2 * EDGE - r);
    const cut = Math.acos(flat / r);
    const outline = new Shape();
    // Drawn from above with the viewer at the bottom of the drawing: laid down, the drawing's y is -z.
    outline.absarc(0, 0, r, -Math.PI / 2 + cut, (3 * Math.PI) / 2 - cut, false);
    outline.closePath();
    const middle = ask.cz - (flat - r) / 2;
    kit.shape('satin', C.epoxy, new ExtrudeGeometry(outline, { depth: tall - 2 * EDGE, bevelEnabled: true, bevelSize: EDGE, bevelThickness: EDGE, bevelSegments: 1, curveSegments: 20 }).rotateX(-Math.PI / 2), ask.cx, foot + EDGE, middle);
    ask.legs.forEach((leg, i) => {
      const x = ask.cx + (i - (ask.legs.length - 1) / 2) * 1.27;
      kit.wire('metal', C.tin, [[leg.x, -3, leg.z], [leg.x, foot * 0.35, leg.z], [x, foot * 0.8, middle], [x, foot + 0.4, middle]], 0.23);
    });
    const words = (ask.body.marking ?? '').replace(/^(.*?[A-Za-z]+)(\d+[A-Za-z]*)$/, '$1\n$2');
    if (words) kit.print(words, 2 * r * Math.sin(cut) * 0.9, tall * 0.62, ask.cx, foot + tall * 0.52, middle + flat + EDGE + 0.03, { turn: UPRIGHT, size: 0.95 });
    return { looks: [] };
  },

  /** A power transistor or regulator: a plastic body on a metal tab with a hole, standing with the metal away from the viewer. */
  to220(kit, ask) {
    const scale = ask.long / 10;
    const [body, tab, thick] = [9.2 * scale, 6.4 * scale, 1.3];
    const foot = Math.max(2, ask.high - body - tab);
    const back = ask.cz - ask.wide / 2;
    kit.box('satin', C.epoxy, ask.long, body, ask.wide - 0.2, ask.cx, foot + body / 2, ask.cz + 0.1);
    // The tab is one piece of metal with the back of the body.
    const plate = new Shape();
    const [w, h] = [ask.long / 2, body + tab];
    plate.moveTo(-w, 0);
    plate.lineTo(w, 0);
    plate.lineTo(w, h - 1);
    plate.lineTo(w - 1, h);
    plate.lineTo(-w + 1, h);
    plate.lineTo(-w, h - 1);
    plate.closePath();
    plate.holes.push(new Shape().absarc(0, body + tab * 0.45, 1.8 * scale, 0, Math.PI * 2, true));
    kit.shape('metal', C.lightGrey, new ExtrudeGeometry(plate, { depth: thick, bevelEnabled: false, curveSegments: 20 }), ask.cx, foot, back);
    for (const leg of ask.legs) {
      kit.blade(leg.x, leg.z, foot + 0.3, 0.8, 0.5);
      kit.box('metal', C.tin, 1.3, Math.min(3, foot * 0.5), 0.5, leg.x, foot - Math.min(3, foot * 0.5) / 2 + 0.1, leg.z);
    }
    if (ask.body.marking) kit.print(ask.body.marking, ask.long * 0.86, body * 0.4, ask.cx, foot + body * 0.6, ask.cz + ask.wide / 2 + 0.03, { turn: UPRIGHT, size: 0.7 });
    return { looks: [] };
  },
};

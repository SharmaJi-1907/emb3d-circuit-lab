// Resistors, capacitors, coils and crystals: the parts with two wire legs (and the resistor network, which is many of them in a row).
import { CylinderGeometry, LatheGeometry, Vector2 } from 'three';
import { C } from './colours.ts';
import { UPRIGHT, type Ask, type Kit, type Makers } from './kit.ts';

/** The wire of a small part. */
const LEAD = 0.28;
const GOLD = 10;
const SILVER = 11;
/** The band for each tolerance in percent. */
const TOLERANCE: Readonly<Record<string, number>> = { '1': 1, '2': 2, '0.5': 5, '0.25': 6, '0.1': 7, '5': GOLD, '10': SILVER };

/**
 * The colour bands of a resistor, as places in `C.bands`: two digits (three for 2 % and better), the multiplier and the tolerance.
 * 0 Ω is a link with one black band.
 */
export function resistorBands(ohms: number, tolerance = 5): number[] {
  if (!(ohms > 0)) return [0];
  const digits = tolerance <= 2 ? 3 : 2;
  let power = Math.floor(Math.log10(ohms)) - (digits - 1);
  let value = Math.round(ohms / 10 ** power);
  if (value >= 10 ** digits) {
    value /= 10;
    power += 1;
  }
  power = Math.min(9, Math.max(-2, power));
  const figures = String(Math.round(value)).padStart(digits, '0').slice(0, digits).split('').map(Number);
  return [...figures, power === -1 ? GOLD : power === -2 ? SILVER : power, TOLERANCE[String(tolerance)] ?? GOLD];
}

/** The three figures printed on a small capacitor: two digits and the number of zeros, in picofarads. 100 nF is 104. */
export function capacitorCode(farads: number): string {
  const pico = farads * 1e12;
  if (!(pico >= 1)) return '';
  if (pico < 100) return String(Math.round(pico));
  const zeros = Math.floor(Math.log10(pico)) - 1;
  const two = Math.round(pico / 10 ** zeros);
  return two >= 100 ? `10${zeros + 1}` : `${two}${zeros}`;
}

/** A value with its prefix, as it is printed on a can: 100µF, 4.7mH. */
function printed(value: number, unit: string): string {
  const steps: readonly (readonly [number, string])[] = [[1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  const [size, prefix] = steps.find(([s]) => value >= s) ?? [1e-12, 'p'];
  return `${Number((value / size).toPrecision(3))}${prefix}${unit}`;
}

/** The two wires of a part that lies between its legs: up out of the board, bent, and into the ends of the body. */
function lyingLeads(kit: Kit, span: number, axis: number, half: number, r = LEAD): void {
  const bend = Math.min(0.7, axis * 0.5);
  kit.wire('metal', C.tin, [[0, -3, 0], [0, axis - bend, 0], [bend, axis, 0], [span / 2 - half + 0.3, axis, 0]], r);
  kit.wire('metal', C.tin, [[span, -3, 0], [span, axis - bend, 0], [span - bend, axis, 0], [span / 2 + half - 0.3, axis, 0]], r);
}

/** Two legs straight up into a body that stands over them. */
function standingLeads(kit: Kit, span: number, top: number, gap = span, r = LEAD): void {
  if (Math.abs(gap - span) < 0.05) {
    kit.leg(0, 0, top, r);
    kit.leg(span, 0, top, r);
    return;
  }
  const [a, b] = [(span - gap) / 2, (span + gap) / 2];
  kit.wire('metal', C.tin, [[0, -3, 0], [0, top * 0.3, 0], [a, top * 0.7, 0], [a, top, 0]], r);
  kit.wire('metal', C.tin, [[span, -3, 0], [span, top * 0.3, 0], [b, top * 0.7, 0], [b, top, 0]], r);
}

/** A body turned on a lathe about the x axis: `points` are [along, radius] from one end to the other. */
const turned = (points: readonly (readonly [number, number])[]): LatheGeometry => new LatheGeometry(points.map(([along, radius]) => new Vector2(radius, along)), 28).rotateZ(-Math.PI / 2);

const axial = (kit: Kit, ask: Ask): { k: Kit; axis: number; r: number; from: number } => {
  const r = ask.wide / 2;
  return { k: kit.frame(0, 0, 0, ask.heading), axis: Math.max(r + 0.3, ask.high - r), r, from: ask.span / 2 - ask.long / 2 };
};

export const passive: Makers = {
  /** A resistor: a small bone with colour bands that say its value. */
  axial(kit, ask) {
    const { k, axis, r, from } = axial(kit, ask);
    const [long, waist] = [ask.long, r * 0.82];
    const bands = resistorBands(ask.number('ohms', 1000), ask.number('tolerance', 5));
    const fine = bands.length > 4;
    lyingLeads(k, ask.span, axis, long / 2);
    const cap = long * 0.2;
    k.shape('satin', fine ? C.resistorBlue : C.resistorTan, turned([[0, 0], [0, r * 0.6], [long * 0.045, r], [cap, r], [cap + long * 0.08, waist], [long - cap - long * 0.08, waist], [long - cap, r], [long * 0.955, r], [long, r * 0.6], [long, 0]]), from, axis, 0);
    const wide = long * 0.075;
    // The first band sits on one end cap and the last, the tolerance, on the other; the rest share the waist between.
    const [waistFrom, waistLong] = [cap + long * 0.1, long - 2 * cap - long * 0.2];
    bands.forEach((band, i) => {
      const end = bands.length > 1 && (i === 0 || i === bands.length - 1);
      const at = bands.length === 1 ? long / 2 : i === 0 ? cap * 0.6 : end ? long - cap * 0.6 : waistFrom + ((i - 0.5) * waistLong) / (bands.length - 2);
      k.rod('satin', C.bands[band] ?? C.black, (end ? r : waist) + 0.02, wide, from + at, axis, 0, { along: 'x' });
    });
    return { looks: ['ohms', 'tolerance'] };
  },

  /** A small disc capacitor on two legs, with its value in three figures. */
  'radial-ceramic'(kit, ask) {
    const k = kit.frame(0, 0, 0, ask.heading);
    const [r, thick] = [ask.long / 2, Math.min(ask.wide, ask.long * 0.55)];
    const y = ask.high - r;
    // Legs further apart than the disc is wide come in to meet it.
    standingLeads(k, ask.span, y - r * 0.5, Math.min(ask.span, r * 1.1));
    k.ball('satin', C.ceramic, r, ask.span / 2, y, 0, [1, 1, thick / ask.long]);
    // Where the dip of the coating runs down the legs.
    for (const x of [0, ask.span]) k.ball('satin', C.ceramic, 0.55, ask.span / 2 + Math.sign(x - ask.span / 2) * Math.min(ask.span / 2, r * 0.55), y - r * 0.85, 0, [1, 1.6, 0.8]);
    k.print(capacitorCode(ask.number('farads', 100e-9)), r * 1.3, r * 0.7, ask.span / 2, y, thick / 2 + 0.03, { ink: C.black, turn: UPRIGHT, size: 0.9 });
    return { looks: ['farads'] };
  },

  /** An electrolytic capacitor: a can in a sleeve, with a stripe down the side of its minus leg. */
  'radial-electrolytic'(kit, ask) {
    const k = kit.frame(0, 0, 0, ask.heading);
    const [r, foot, top] = [ask.long / 2, 0.5, ask.high];
    const x = ask.span / 2;
    const minus = /minus|^k$|neg|-/.test(ask.legs[0]?.pin ?? '') ? -1 : 1;
    standingLeads(k, ask.span, foot + 0.2);
    const groove = Math.min(1.6, (top - foot) * 0.14);
    k.shape('gloss', C.sleeveBlue, new LatheGeometry([[0, 0], [r * 0.9, 0], [r, 0.25], [r, groove], [r * 0.9, groove + 0.25], [r, groove + 0.6], [r, top - foot - 0.3], [r * 0.93, top - foot], [r * 0.8, top - foot]].map(([a, b]) => new Vector2(a, b)), 32), x, foot, 0);
    k.rod('metal', C.lightGrey, r * 0.82, 0.1, x, top - 0.02, 0);
    // The marks pressed into the top, where it opens if the capacitor fails.
    for (const turn of [0, Math.PI / 2]) k.box('matte', C.grey, r * 1.3, 0.03, 0.12, x, top + 0.035, 0, [0, turn + Math.PI / 4, 0]);
    k.rod('satin', C.black, r * 0.9, 0.3, x, foot + 0.05, 0);
    // The stripe is printed on the sleeve, round with it, on the side of the minus leg and turned a little to the viewer.
    const [long, middle] = [top - foot - groove - 1.2, foot + groove + 0.7 + (top - foot - groove - 1.2) / 2];
    const at = minus * 0.8;
    k.shape('gloss', C.sleeveStripe, new CylinderGeometry(r + 0.02, r + 0.02, long, 10, 1, true, at - 0.42, 0.84), x, middle, 0);
    const signs = Math.max(2, Math.round(long / 2.6));
    for (let i = 0; i < signs; i++) k.box('gloss', C.sleeveBlue, 0.1, 0.32, r * 0.34, x + Math.sin(at) * (r + 0.02), middle + ((i + 0.5) / signs - 0.5) * long * 0.8, Math.cos(at) * (r + 0.02), [0, at - Math.PI / 2, 0]);
    k.print(printed(ask.number('farads', 100e-6), 'F'), r * 1.5, r * 0.62, x - minus * r * 0.45, (foot + top) / 2 + r * 0.3, r + 0.03, { ink: C.sleeveStripe, turn: UPRIGHT, size: 0.8 });
    return { looks: ['farads'] };
  },

  /** A coil. Standing on two near legs it is a drum of ferrite wound with copper wire; lying between far legs, a moulded one. */
  inductor(kit, ask) {
    if (ask.span > ask.long) {
      const { k, axis, r, from } = axial(kit, ask);
      lyingLeads(k, ask.span, axis, ask.long / 2, 0.32);
      k.shape('satin', C.pcbGreen, turned([[0, 0], [0, r * 0.5], [ask.long * 0.12, r], [ask.long * 0.88, r], [ask.long, r * 0.5], [ask.long, 0]]), from, axis, 0);
      [1, 0, 2, GOLD].forEach((band, i) => k.rod('satin', C.bands[band] ?? C.black, r + 0.02, ask.long * 0.07, from + ask.long * (0.22 + i * 0.15 + (i === 3 ? 0.1 : 0)), axis, 0, { along: 'x' }));
      return { looks: [] };
    }
    const k = kit.frame(0, 0, 0, ask.heading);
    const [r, foot, x] = [ask.long / 2, 0.6, ask.span / 2];
    const tall = ask.high - foot;
    const rim = Math.min(1.6, tall * 0.16);
    standingLeads(k, ask.span, foot + 0.2, ask.span, 0.35);
    k.rod('matte', C.ferrite, r, rim, x, foot + rim / 2, 0);
    k.rod('matte', C.ferrite, r, rim, x, ask.high - rim / 2, 0);
    k.rod('gloss', C.enamel, r * 0.88, tall - 2 * rim, x, foot + tall / 2, 0);
    // The turns of the wire.
    const turns = Math.max(4, Math.round((tall - 2 * rim) / 0.9));
    for (let i = 0; i < turns; i++) k.rod('gloss', C.copper, r * 0.9, 0.42, x, foot + rim + ((i + 0.5) * (tall - 2 * rim)) / turns, 0, { sides: 24 });
    k.print(printed(ask.number('henries', 1e-3), 'H'), r * 1.3, r * 0.55, x, ask.high + 0.02, 0, { ink: C.silk, size: 0.85 });
    return { looks: ['henries'] };
  },

  /** Several resistors in one thin body that stands on a row of legs. A dot marks the common leg. */
  'resistor-network'(kit, ask) {
    const foot = 0.9;
    for (const leg of ask.legs) kit.blade(leg.x, leg.z, foot + 0.3, 0.5, 0.25);
    kit.box('matte', C.epoxy, ask.long, ask.high - foot, ask.wide, ask.cx, foot + (ask.high - foot) / 2, ask.cz);
    const face = ask.cz + ask.wide / 2 + 0.02;
    kit.print(ask.body.marking ?? capacitorCode(ask.number('ohms', 10e3) * 1e-12), ask.long * 0.7, (ask.high - foot) * 0.6, ask.cx + ask.long * 0.08, foot + (ask.high - foot) / 2, face, { ink: C.silk, turn: UPRIGHT, size: 0.8 });
    kit.rod('satin', C.silk, 0.4, 0.03, ask.cx - ask.long / 2 + 1.2, foot + (ask.high - foot) / 2, face, { along: 'z' });
    return { looks: ['ohms'] };
  },

  /** A quartz crystal in its low metal can. */
  crystal(kit, ask) {
    const k = kit.frame(0, 0, 0, ask.heading);
    const [foot, x, r] = [0.4, ask.span / 2, ask.wide / 2];
    const [straight, tall] = [ask.long - ask.wide, ask.high - foot];
    k.leg(0, 0, foot + 0.2, 0.22);
    k.leg(ask.span, 0, foot + 0.2, 0.22);
    const can = (finish: 'metal', grow: number, high: number, y: number): void => {
      k.box(finish, C.steel, straight, high, 2 * (r + grow), x, y, 0);
      for (const side of [-1, 1]) k.rod(finish, C.steel, r + grow, high, x + (side * straight) / 2, y, 0);
    };
    can('metal', 0.35, 0.4, foot + 0.2);
    can('metal', 0, tall, foot + tall / 2);
    if (ask.body.marking) k.print(ask.body.marking, straight * 0.95, ask.wide * 0.55, x, ask.high + 0.02, 0, { ink: C.charcoal, size: 0.85 });
    return { looks: [] };
  },
};

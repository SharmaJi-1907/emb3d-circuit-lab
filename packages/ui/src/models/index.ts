// 3D models of parts, made in code from a part's `body`. The bench, the 3D section and the pictures in the parts list all use these.
// One file for each family of shapes; kit.ts has what they are all made of. A new shape: a maker in its family's file,
// and its name in the list in the team brief (`Body.shape`).
import { propOf, type Body, type Part, type PartDef } from '@anu/contract';
import { Box3, type Object3D, type Vector3 } from 'three';
import { board, freeBoards } from './board.ts';
import { chips } from './chips.ts';
import { C } from './colours.ts';
import { displays } from './displays.ts';
import { freeShared, Kit, PITCH, type Acts, type Ask, type Maker, type Makers, type PartState } from './kit.ts';
import { motors } from './motors.ts';
import { passive } from './passive.ts';
import { power } from './power.ts';
import { semiconductors } from './semiconductors.ts';
import { sensors } from './sensors.ts';
import { switches } from './switches.ts';

export { mirrors, PITCH, type PartState } from './kit.ts';
export { partPicture } from './picture.ts';

/**
 * Millimetres, y up. x: along the breadboard to the right (`Leg.col`); -z: across it, away from the viewer (`Leg.row`).
 * A part for a breadboard has its first leg at (0, 0, 0), where y = 0 is the top of the breadboard and the legs go
 * below it. A part that lies beside it has its middle at (0, 0, 0), and y = 0 is the table.
 */
export interface PartModel {
  readonly object: Object3D;
  /** For each pin of the part, where a wire or a marker meets it. */
  readonly pins: ReadonlyMap<string, Vector3>;
  /** Shows what it is doing. Cheap, for every frame. Answers whether anything looks different. */
  live(state: PartState): boolean;
  /** Its values changed: the bands of a resistor, the colour of an LED, a knob, a lever. False: it needs a new model. */
  change(props: Part['props']): boolean;
  dispose(): void;
}

const SHAPES: Makers = { ...passive, ...semiconductors, ...chips, ...switches, ...displays, ...sensors, ...motors, ...power, board };

/** Every `Body.shape` that has a model of its own. Any other gets a neat box with its name on. */
export const SHAPE_NAMES: readonly string[] = Object.keys(SHAPES);

/** A shape nobody has modelled yet: a box of the right size with its name on, and its legs. */
const plainBox: Maker = (kit, ask) => {
  const lift = ask.body.mounts === 'beside' ? 0 : 0.6;
  kit.box('satin', C.charcoal, ask.long, ask.high, ask.wide, ask.cx, lift + ask.high / 2, ask.cz);
  kit.print(ask.body.marking ?? ask.def.name, ask.long * 0.9, Math.min(ask.wide * 0.8, ask.long * 0.3), ask.cx, lift + ask.high + 0.02, ask.cz);
  if (ask.body.mounts !== 'beside') for (const leg of ask.legs) kit.leg(leg.x, leg.z, lift + 0.2);
};

function askOf(def: PartDef, body: Body, props: Part['props']): Ask {
  const raw = body.legs.map((leg) => ({ pin: leg.pin, x: leg.col * PITCH, z: -leg.row * PITCH }));
  const [xs, zs] = [raw.map((l) => l.x), raw.map((l) => l.z)];
  const mid = (of: readonly number[]): number => (of.length ? (Math.min(...of) + Math.max(...of)) / 2 : 0);
  // A part beside the breadboard has its middle at the origin, so its legs are counted from their middle.
  const [dx, dz] = body.mounts === 'beside' ? [mid(xs), mid(zs)] : [0, 0];
  const legs = raw.map((l) => ({ pin: l.pin, x: l.x - dx, z: l.z - dz }));
  const [first, last] = [legs[0], legs[legs.length - 1]];
  const [along, across] = first && last ? [last.x - first.x, last.z - first.z] : [0, 0];
  const value: Ask['value'] = (key) => propOf(def, props, key);
  const typed = <T>(key: string, kind: string, or: T): T => {
    const v = value(key);
    return typeof v === kind ? (v as T) : or;
  };
  return {
    def,
    body,
    legs,
    cx: mid(xs) - dx,
    cz: mid(zs) - dz,
    span: Math.hypot(along, across),
    heading: -Math.atan2(across, along),
    long: body.size[0],
    wide: body.size[1],
    high: body.size[2],
    value,
    number: (key, or) => typed(key, 'number', or),
    text: (key, or) => typed(key, 'string', or),
    flag: (key, or) => typed(key, 'boolean', or),
  };
}

/** The 3D model of a part, or null when it exists in the drawing only (a ground sign). */
export function partModel(def: PartDef, props: Part['props']): PartModel | null {
  const body = def.body;
  if (!body) return null;
  const kit = new Kit();
  const ask = askOf(def, body, props);
  // A wire meets a leg where it enters the breadboard. A maker may say otherwise.
  for (const leg of ask.legs) if (!kit.pins.has(leg.pin)) kit.pin(leg.pin, leg.x, 0, leg.z);
  const acts: Acts = (SHAPES[body.shape] ?? plainBox)(kit, ask) ?? {};
  // Pins nobody placed stand in a row along the front edge.
  const loose = def.pins.filter((pin) => !kit.pins.has(pin.id));
  const step = Math.min(PITCH, ask.long / Math.max(1, loose.length));
  loose.forEach((pin, i) => kit.pin(pin.id, ask.cx + (i - (loose.length - 1) / 2) * step, Math.min(1, ask.high), ask.cz + ask.wide / 2));
  const owned = kit.finish();

  const lookOf = (of: Part['props']): string => (acts.looks ?? def.props.map((p) => p.key)).map((key) => String(propOf(def, of, key))).join('|');
  let look = lookOf(props);
  return {
    object: kit.group,
    pins: kit.pins,
    live: acts.live ?? (() => false),
    change(next) {
      const wanted = lookOf(next);
      if (wanted === look) return true;
      if (!acts.change?.(askOf(def, body, next))) return false;
      look = wanted;
      return true;
    },
    dispose() {
      kit.group.clear();
      for (const thing of owned) thing.dispose();
      owned.length = 0;
    },
  };
}

/** The room a part takes on the bench, in millimetres from its first leg (or from its middle, for a part beside the breadboard). */
export interface Footprint {
  /** Along the breadboard: from, to. */
  readonly x: readonly [from: number, to: number];
  /** Across it: from the far side (negative) to the near side. */
  readonly z: readonly [from: number, to: number];
  readonly high: number;
}

const footprints = new Map<string, Footprint | null>();

/** The model's box with everything that moves on it taken through its whole way: a horn that turns, a button going down. */
function roomOf(model: PartModel): Footprint {
  const box = new Box3();
  const now = new Box3();
  for (const degrees of [0, 45, 90, 135, 180]) {
    model.live({ glow: 0, shown: null, degrees, pressed: degrees > 0 });
    box.union(now.setFromObject(model.object));
  }
  return { x: [box.min.x, box.max.x], z: [box.min.z, box.max.z], high: box.max.y };
}

/**
 * Where a part's model really is: measured on the model, with its leads, tails and whatever hangs over its legs.
 * `body.size` is the size of the real part's body and says nothing of where that lies over the legs; a display has its
 * pins along one edge, a servo has ears and a lead. Whoever places parts side by side uses this.
 */
export function footprint(def: PartDef, props: Part['props'] = {}): Footprint | null {
  // Only a choice (how many cells) can change the size; a knob or a value cannot.
  const choices = def.props.filter((p) => p.kind === 'choice').map((p) => String(propOf(def, props, p.key)));
  const key = `${def.type} ${JSON.stringify(def.body)} ${choices.join(' ')}`;
  let known = footprints.get(key);
  if (known === undefined) {
    const model = partModel(def, props);
    known = model ? roomOf(model) : null;
    model?.dispose();
    footprints.set(key, known);
  }
  return known;
}

/** Frees what all models share (shapes, materials, the look of the boards). Dispose the models first; call it when the bench closes or the theme changes. */
export function freeModels(): void {
  footprints.clear();
  freeShared();
  freeBoards();
}

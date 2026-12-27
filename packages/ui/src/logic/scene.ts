// A circuit worked out for drawing and for finding what is under the pointer.
import type { Circuit, Junction, Part, PartDef, Point, Shape, Wire } from '@anu/contract';
import { propOf } from '@anu/contract';
import { endKey, place, wirePath, type DefOf } from '@anu/document';
import { boxOf, type Box } from './view.ts';

export interface PartView {
  readonly part: Part;
  /** Undefined for a part made by a newer Anu. */
  readonly def: PartDef | undefined;
  readonly box: Box;
}
export interface PinView {
  readonly part: Part;
  readonly pin: string;
  readonly at: Point;
  readonly joined: boolean;
}
export interface WireView {
  readonly wire: Wire;
  readonly path: readonly Point[];
}
export interface JunctionView {
  readonly junction: Junction;
  /** How many wires end here. One means a loose end. */
  readonly wires: number;
}
export interface Scene {
  readonly circuit: Circuit;
  readonly parts: readonly PartView[];
  readonly pins: readonly PinView[];
  readonly wires: readonly WireView[];
  readonly junctions: readonly JunctionView[];
}

const boxes = new WeakMap<PartDef, Box>();

/** The space a symbol takes, in its own squares. */
export function symbolBox(def: PartDef): Box {
  const known = boxes.get(def);
  if (known) return known;
  const xs: number[] = def.pins.map((p) => p.x);
  const ys: number[] = def.pins.map((p) => p.y);
  for (const shape of def.symbol) {
    if ('line' in shape) shape.line.forEach((n, i) => (i % 2 ? ys : xs).push(n));
    else if ('text' in shape) {
      xs.push(shape.at[0]);
      ys.push(shape.at[1]);
    } else {
      const [x, y, r] = 'circle' in shape ? shape.circle : shape.arc;
      xs.push(x - r, x + r);
      ys.push(y - r, y + r);
    }
  }
  const box = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  boxes.set(def, box);
  return box;
}

/** The picture of a part as it is now: a closed switch and a held button have one of their own. */
export function symbolNow(part: Pick<Part, 'props'>, def: PartDef, held: boolean): readonly Shape[] {
  const on = held || (def.controls !== undefined && propOf(def, part.props, def.controls) === true);
  return (on && def.symbolOn) || def.symbol;
}

/** Where the small light of a board is in its symbol: the circle drawn just before the letter L. Null for a part without one. */
export function lampOf(def: PartDef): Point | null {
  const letter = def.board === undefined ? -1 : def.symbol.findIndex((shape) => 'text' in shape && shape.text === 'L');
  const lamp = def.symbol[letter - 1];
  return lamp && 'circle' in lamp ? { x: lamp.circle[0], y: lamp.circle[1] } : null;
}

const UNKNOWN: Box = { left: -1, top: -1, right: 1, bottom: 1 };

export function partBox(part: Pick<Part, 'x' | 'y' | 'turn' | 'mirror'>, def: PartDef | undefined): Box {
  const b = def ? symbolBox(def) : UNKNOWN;
  return boxOf(place(part, { x: b.left, y: b.top }), place(part, { x: b.right, y: b.bottom }));
}

/** A circuit never changes once made, so its scene is worked out once. */
const scenes = new WeakMap<Circuit, Scene>();

export function sceneOf(circuit: Circuit, defOf: DefOf): Scene {
  const known = scenes.get(circuit);
  if (known) return known;
  const ends = new Map<string, number>();
  const wires = [...circuit.wires.values()].map((wire) => {
    for (const end of [wire.a, wire.b]) ends.set(endKey(end), (ends.get(endKey(end)) ?? 0) + 1);
    return { wire, path: wirePath(circuit, defOf, wire) };
  });
  const parts = [...circuit.parts.values()].map((part) => {
    const def = defOf(part.type);
    return { part, def, box: partBox(part, def) };
  });
  const pins = parts.flatMap(({ part, def }) =>
    (def?.pins ?? []).map((p) => ({ part, pin: p.id, at: place(part, p), joined: ends.has(endKey({ part: part.id, pin: p.id })) })),
  );
  const junctions = [...circuit.junctions.values()].map((junction) => ({ junction, wires: ends.get(endKey({ junction: junction.id })) ?? 0 }));
  const scene = { circuit, parts, pins, wires, junctions };
  scenes.set(circuit, scene);
  return scene;
}

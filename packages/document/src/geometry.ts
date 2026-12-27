import type { Circuit, End, Part, PartDef, Point, Wire } from '@anu/contract';
import { isPinEnd } from '@anu/contract';

export type DefOf = (type: string) => PartDef | undefined;

/** A point of a part's symbol, on the page. Mirrored first, then turned, then moved. */
export function place(part: Pick<Part, 'x' | 'y' | 'turn' | 'mirror'>, p: Point): Point {
  let x = part.mirror ? -p.x : p.x;
  let y = p.y;
  for (let i = 0; i < part.turn; i++) [x, y] = [-y, x];
  // `+ 0` turns -0 into 0, so equal points also look equal.
  return { x: part.x + x + 0, y: part.y + y + 0 };
}

export function endAt(circuit: Circuit, defOf: DefOf, end: End): Point | undefined {
  if (!isPinEnd(end)) return circuit.junctions.get(end.junction);
  const part = circuit.parts.get(end.part);
  const pin = part && defOf(part.type)?.pins.find((p) => p.id === end.pin);
  return part && pin && place(part, pin);
}

/** The corners of a wire as drawn: only straight lines along the grid, going across before going up or down. */
export function wirePath(circuit: Circuit, defOf: DefOf, wire: Wire): Point[] {
  const a = endAt(circuit, defOf, wire.a);
  const b = endAt(circuit, defOf, wire.b);
  if (!a || !b) return [];
  return elbow([a, ...wire.bends, b]);
}

export function elbow(points: readonly Point[]): Point[] {
  const path: Point[] = [];
  for (const p of points) {
    const last = path.at(-1);
    if (last && last.x === p.x && last.y === p.y) continue;
    if (last && last.x !== p.x && last.y !== p.y) path.push({ x: p.x, y: last.y });
    path.push({ x: p.x, y: p.y });
  }
  // Drop points in the middle of a straight line.
  return path.filter((p, i) => {
    const [before, after] = [path[i - 1], path[i + 1]];
    if (!before || !after) return true;
    const straight = (before.x === p.x && p.x === after.x) || (before.y === p.y && p.y === after.y);
    const between = (p.x - before.x) * (after.x - p.x) >= 0 && (p.y - before.y) * (after.y - p.y) >= 0;
    return !(straight && between);
  });
}

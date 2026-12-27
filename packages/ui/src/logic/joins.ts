// A pin put down exactly on another pin or on a wire looks joined, so it must be joined. This finds those places.
import type { End, Point } from '@anu/contract';
import { isPinEnd } from '@anu/contract';
import type { Nets, Target } from '@anu/document';
import { hitWire } from './hit.ts';
import type { Scene } from './scene.ts';

export interface Join {
  readonly from: End;
  readonly to: Target;
  readonly at: Point;
}

/** `moved`: the parts and junctions being put down. `nets`: who is joined already. */
export function touching(scene: Scene, moved: ReadonlySet<string>, nets: Nets): Join[] {
  const still = new Map<string, End>();
  const key = (p: Point): string => `${p.x},${p.y}`;
  for (const { junction } of scene.junctions) if (!moved.has(junction.id)) still.set(key(junction), { junction: junction.id });
  for (const pin of scene.pins) if (!moved.has(pin.part.id)) still.set(key(pin.at), { part: pin.part.id, pin: pin.pin });
  const found: { join: Join; net: number | undefined }[] = [];
  const look = (from: End, at: Point): void => {
    const mine = nets.of(from);
    const other = still.get(key(at));
    if (other) {
      if (mine === undefined || nets.of(other) !== mine) found.push({ join: { from, to: other, at }, net: nets.of(other) });
      return;
    }
    const wire = hitWire(scene, at, 0.01);
    const a = wire && scene.circuit.wires.get(wire.id)?.a;
    if (!wire || !a || (mine !== undefined && nets.of(a) === mine)) return;
    found.push({ join: { from, to: { wire: wire.id, at }, at }, net: nets.of(a) });
  };
  for (const pin of scene.pins) if (moved.has(pin.part.id)) look({ part: pin.part.id, pin: pin.pin }, pin.at);
  for (const { junction } of scene.junctions) if (moved.has(junction.id)) look({ junction: junction.id }, { x: junction.x, y: junction.y });
  // Two pins of one part on the same wire would short the part out. Nobody wants that by accident.
  return found
    .filter(({ join, net }) => {
      const from = join.from;
      return !isPinEnd(from) || !found.some((f) => f.join !== join && f.net === net && isPinEnd(f.join.from) && f.join.from.part === from.part);
    })
    .map((f) => f.join);
}

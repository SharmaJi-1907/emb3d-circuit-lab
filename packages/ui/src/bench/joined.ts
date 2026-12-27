// Which pins a laid-out bench joins, worked out from the breadboard's own rules alone: the holes of a strip are joined,
// a rail is joined from end to end, and a jumper wire joins its two ends. Used to prove that the bench is the schematic.
import { stripOf } from './board.ts';
import { isHoleEnd, type BenchPlan, type WireEnd } from './plan.ts';

/** For each pin that is in a hole or has a wire (`part.pin`): a name that pins have in common exactly when they are joined. */
export function joinedPins(plan: BenchPlan): Map<string, string> {
  const parent = new Map<string, string>();
  const top = (key: string): string => {
    let at = key;
    for (let next = parent.get(at); next !== undefined && next !== at; next = parent.get(at)) at = next;
    return at;
  };
  const join = (a: string, b: string): void => void parent.set(top(a), top(b));
  const nodeOf = (end: WireEnd): string => (isHoleEnd(end) ? `strip ${stripOf(end)}` : `${end.part}.${end.pin}`);
  const pins = new Set<string>();
  for (const stand of plan.stands.values()) {
    if (stand.on !== 'board') continue;
    for (const leg of stand.legs) {
      pins.add(`${stand.id}.${leg.pin}`);
      join(`${stand.id}.${leg.pin}`, nodeOf(leg.hole));
    }
  }
  for (const wire of plan.jumpers) {
    for (const end of [wire.a, wire.b]) if (!isHoleEnd(end)) pins.add(nodeOf(end));
    join(nodeOf(wire.a), nodeOf(wire.b));
  }
  return new Map([...pins].map((pin) => [pin, top(pin)]));
}

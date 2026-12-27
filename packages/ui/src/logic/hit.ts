// What is under the pointer, and where a wire would end there.
import type { End, Point } from '@anu/contract';
import type { Target } from '@anu/document';
import { inside, rounded } from './view.ts';
import type { Scene } from './scene.ts';

export type Hit =
  | { readonly on: 'pin'; readonly part: string; readonly pin: string; readonly at: Point }
  | { readonly on: 'junction'; readonly id: string; readonly at: Point }
  | { readonly on: 'part'; readonly id: string }
  /** `at` is the nearest whole square on the wire. */
  | { readonly on: 'wire'; readonly id: string; readonly at: Point; readonly segment: number };

/** How near is near enough, in pixels. Generous, for a cheap mouse. */
const NEAR_PIN = 12;
const NEAR_WIRE = 9;

const limited = (pixels: number, scale: number, least: number, most: number): number => Math.min(most, Math.max(least, pixels / scale));

const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(a, b), Math.max(Math.min(a, b), v));

export function hitWire(scene: Scene, p: Point, near: number): Extract<Hit, { on: 'wire' }> | undefined {
  let best: Extract<Hit, { on: 'wire' }> | undefined;
  let bestFar = near;
  for (const { wire, path } of scene.wires) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      const on = { x: clamp(p.x, a.x, b.x), y: clamp(p.y, a.y, b.y) };
      const far = Math.hypot(p.x - on.x, p.y - on.y);
      if (far > bestFar) continue;
      bestFar = far;
      best = { on: 'wire', id: wire.id, at: rounded(on), segment: i };
    }
  }
  return best;
}

function hitDot(scene: Scene, p: Point, near: number): Hit | undefined {
  let best: Hit | undefined;
  let bestFar = near;
  for (const pin of scene.pins) {
    const far = Math.hypot(p.x - pin.at.x, p.y - pin.at.y);
    if (far > bestFar) continue;
    bestFar = far;
    best = { on: 'pin', part: pin.part.id, pin: pin.pin, at: pin.at };
  }
  for (const { junction } of scene.junctions) {
    const far = Math.hypot(p.x - junction.x, p.y - junction.y);
    // On the same spot the pin wins: it is what the user sees.
    if (far >= bestFar) continue;
    bestFar = far;
    best = { on: 'junction', id: junction.id, at: { x: junction.x, y: junction.y } };
  }
  return best;
}

/** Pins first, because they are small, then parts, then wires. */
export function hitTest(scene: Scene, p: Point, scale: number): Hit | undefined {
  const dot = hitDot(scene, p, limited(NEAR_PIN, scale, 0.4, 0.75));
  if (dot) return dot;
  let part: Hit | undefined;
  let nearest = Infinity;
  for (const { part: item, box } of scene.parts) {
    if (!inside(box, p, 0.3)) continue;
    const far = Math.hypot(p.x - (box.left + box.right) / 2, p.y - (box.top + box.bottom) / 2);
    if (far >= nearest) continue;
    nearest = far;
    part = { on: 'part', id: item.id };
  }
  return part ?? hitWire(scene, p, limited(NEAR_WIRE, scale, 0.3, 0.9));
}

export interface Landing {
  readonly target: Target;
  readonly at: Point;
  readonly on: 'pin' | 'junction' | 'wire' | 'paper';
}

/** Where a wire ends when the pointer is let go here. */
export function landingAt(scene: Scene, p: Point, scale: number): Landing {
  const hit = hitDot(scene, p, limited(NEAR_PIN * 1.3, scale, 0.45, 0.9)) ?? hitWire(scene, p, limited(NEAR_WIRE, scale, 0.3, 0.9));
  if (hit?.on === 'pin') return { target: { part: hit.part, pin: hit.pin }, at: hit.at, on: 'pin' };
  if (hit?.on === 'junction') return { target: { junction: hit.id }, at: hit.at, on: 'junction' };
  if (hit?.on === 'wire') return { target: { wire: hit.id, at: hit.at }, at: hit.at, on: 'wire' };
  const at = rounded(p);
  return { target: { at }, at, on: 'paper' };
}

/** The end of a wire that is nearest to a point: where an oscilloscope clip goes when the wire is clicked. */
export function nearestEnd(scene: Scene, wireId: string, p: Point): End | undefined {
  const view = scene.wires.find((w) => w.wire.id === wireId);
  const [first, last] = [view?.path[0], view?.path.at(-1)];
  if (!view || !first || !last) return undefined;
  return Math.hypot(p.x - first.x, p.y - first.y) <= Math.hypot(p.x - last.x, p.y - last.y) ? view.wire.a : view.wire.b;
}

/** New corners for a wire after one straight piece of it was pushed sideways. */
export function pushSegment(path: readonly Point[], segment: number, by: Point): Point[] {
  const [a, b] = [path[segment], path[segment + 1]];
  if (!a || !b) return path.slice(1, -1);
  const across = a.y === b.y ? { x: 0, y: by.y } : { x: by.x, y: 0 };
  const shift = (p: Point): Point => ({ x: p.x + across.x, y: p.y + across.y });
  return [...path.slice(1, Math.max(1, segment)), shift(a), shift(b), ...path.slice(segment + 2, -1)];
}

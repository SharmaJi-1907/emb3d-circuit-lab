// Picks the corners of a wire so that it does not run over other pins, parts or wires, if there is a simple way round.
import type { Point } from '@anu/contract';
import { elbow } from '@anu/document';
import type { Scene } from './scene.ts';

const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
const between = (v: number, a: number, b: number): boolean => v >= Math.min(a, b) && v <= Math.max(a, b);

function cost(scene: Scene, path: readonly Point[]): number {
  const [from, to] = [path[0]!, path.at(-1)!];
  let total = path.length * 0.6;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const flat = a.y === b.y;
    total += (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * 0.05;
    for (const { at } of scene.pins) {
      if (!same(at, from) && !same(at, to) && between(at.x, a.x, b.x) && between(at.y, a.y, b.y)) total += 10;
    }
    for (const { box } of scene.parts) {
      const over =
        Math.max(a.x, b.x) > box.left + 0.4 && Math.min(a.x, b.x) < box.right - 0.4 && Math.max(a.y, b.y) > box.top + 0.4 && Math.min(a.y, b.y) < box.bottom - 0.4;
      if (over) total += 4;
    }
    for (const { path: other } of scene.wires) {
      for (let k = 0; k + 1 < other.length; k++) {
        const [c, d] = [other[k]!, other[k + 1]!];
        if (flat !== (c.y === d.y)) continue;
        const overlap = flat
          ? a.y === c.y && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) > Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))
          : a.x === c.x && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) > Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
        if (overlap) total += 3;
      }
    }
  }
  return total;
}

/** The corners between two points. `free` also tries going round, for when the user has not put corners themselves. */
export function route(scene: Scene, from: Point, to: Point, free: boolean): Point[] {
  const ways: Point[][] = [[], [{ x: from.x, y: to.y }]];
  if (free) {
    const [mx, my] = [Math.round((from.x + to.x) / 2), Math.round((from.y + to.y) / 2)];
    const [left, right] = [Math.min(from.x, to.x) - 2, Math.max(from.x, to.x) + 2];
    const [top, bottom] = [Math.min(from.y, to.y) - 2, Math.max(from.y, to.y) + 2];
    for (const x of [mx, left, right]) ways.push([{ x, y: from.y }, { x, y: to.y }]);
    for (const y of [my, top, bottom]) ways.push([{ x: from.x, y }, { x: to.x, y }]);
  }
  let best: Point[] = [];
  let least = Infinity;
  for (const way of ways) {
    const path = elbow([from, ...way, to]);
    const c = path.length < 2 ? 0 : cost(scene, path);
    if (c >= least) continue;
    least = c;
    best = path.slice(1, -1);
  }
  return best;
}

// Whether a drawn circuit can be read without doubt.
import type { Point } from '@anu/contract';
import { netsOf, type Doc } from '@anu/document';
import { sceneOf } from '../src/logic/scene.ts';
import { defOf } from './helpers.ts';

export interface Tidy {
  /** What would make a reader take two things for one: each is a mistake. */
  readonly doubts: string[];
  /** Where two wires that are not joined cross. Allowed, but the fewer the better. */
  readonly crossings: Point[];
}

type Line = { readonly a: Point; readonly b: Point; readonly net: number; readonly name: string };

export function tidy(circuit: Doc['circuit']): Tidy {
  const { parts, pins, wires } = sceneOf(circuit, defOf);
  const { of } = netsOf(circuit, defOf, 1);
  const doubts: string[] = [];
  const crossings: Point[] = [];
  const lines = wires.flatMap(({ wire, path }): Line[] => {
    const name = [wire.a, wire.b].map((end) => ('part' in end ? `${end.part}.${end.pin}` : 'a junction')).join(' to ');
    return path.slice(1).map((b, i) => ({ a: path[i]!, b, net: of(wire.a)!, name }));
  });
  const on = ({ a, b }: Line, p: Point): boolean => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  lines.forEach((p, i) => {
    for (const q of lines.slice(i + 1)) {
      if (p.net === q.net) continue;
      if ([p.a, p.b].some((end) => on(q, end)) || [q.a, q.b].some((end) => on(p, end))) doubts.push(`the wire ${p.name} touches ${q.name}`);
      else if ((p.a.x === p.b.x) !== (q.a.x === q.b.x)) {
        const [up, across] = p.a.x === p.b.x ? [p, q] : [q, p];
        const at = { x: up.a.x, y: across.a.y };
        if (on(up, at) && on(across, at)) crossings.push(at);
      }
    }
    for (const pin of pins) if (on(p, pin.at) && of({ part: pin.part.id, pin: pin.pin }) !== p.net) doubts.push(`the wire ${p.name} runs over ${pin.part.id}.${pin.pin}`);
  });
  parts.forEach(({ box: p, part }, i) => {
    for (const { box: q, part: other } of parts.slice(i + 1)) {
      if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) doubts.push(`${part.id} lies on ${other.id}`);
    }
  });
  return { doubts, crossings };
}

import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/app/examples.ts';
import { pictureOf } from '../src/learn/example-picture.ts';
import { LESSONS } from '../src/learn/lessons.ts';
import { defOf } from './helpers.ts';

describe('lessons', () => {
  it('has one for every example, and none for an example that is gone', () => {
    expect(Object.keys(LESSONS).sort()).toEqual(EXAMPLES.map((x) => x.id).sort());
  });

  it('says in a whole sentence what is learned', () => {
    for (const [id, lesson] of Object.entries(LESSONS)) {
      expect(lesson.learn, id).toMatch(/^[a-zA-Z].{20,}\.$/);
    }
  });
});

describe('the picture of an example', () => {
  for (const example of EXAMPLES) {
    it(`${example.id}: shows every part and every wire`, () => {
      const p = pictureOf(example, defOf);
      expect(p.wires.length).toBe(example.wires.length);
      for (const path of p.wires) expect(path.length).toBeGreaterThanOrEqual(2);
      // Every part has strokes of its own, so there are at least as many as parts.
      expect(p.strokes.length + p.fills.length).toBeGreaterThanOrEqual(Object.keys(example.parts).length);
      expect(p.box.right - p.box.left).toBeGreaterThan(2);
      expect(p.box.bottom - p.box.top).toBeGreaterThan(2);
      // Everything drawn lies inside the box.
      const inside = (x: number, y: number): boolean => x >= p.box.left && x <= p.box.right && y >= p.box.top && y <= p.box.bottom;
      for (const at of p.wires.flat()) expect(inside(at.x, at.y), `wire corner ${at.x},${at.y}`).toBe(true);
      for (const t of p.texts) expect(inside(t.at.x, t.at.y), `text ${t.text}`).toBe(true);
      for (const d of [...p.strokes, ...p.fills]) expect(d, 'path data').not.toMatch(/NaN|Infinity/);
    });
  }

  it('turns a part as the page does: the LED of the first example stands upright', () => {
    const led = EXAMPLES.find((x) => x.id === 'led')!;
    const p = pictureOf(led, defOf);
    // The LED is at x = 10, turned a quarter: its wires leave it above and below, at the same x.
    const ends = p.wires.flatMap((path) => [path[0]!, path.at(-1)!]).filter((at) => at.x === 10);
    expect(new Set(ends.map((at) => at.y)).size).toBe(2);
  });

  it('marks the place where two wires end on one pin', () => {
    const p = pictureOf(EXAMPLES.find((x) => x.id === 'led')!, defOf);
    // The ground's wire and the LED's wire both end on the battery's minus pin.
    expect(p.joints.length).toBe(1);
  });
});

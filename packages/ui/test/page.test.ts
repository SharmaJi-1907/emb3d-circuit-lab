import { describe, expect, it } from 'vitest';
import { wirePath } from '@anu/document';
import { hitTest, landingAt, pushSegment } from '../src/logic/hit.ts';
import { touching } from '../src/logic/joins.ts';
import { route } from '../src/logic/route.ts';
import { lampOf, sceneOf, symbolNow } from '../src/logic/scene.ts';
import { fitTo, linesThatFit, toPage, toScreen, WheelKind, zoomAt } from '../src/logic/view.ts';
import { netsOf } from '@anu/document';
import { add, defOf, newEditor, pin, wire } from './helpers.ts';

describe('the view', () => {
  it('keeps the point under the pointer when zooming, also at the limits', () => {
    const v = { x: 100, y: 50, scale: 20 };
    for (const factor of [1.3, 0.1, 100]) {
      const at = { x: 333, y: 222 };
      const after = toPage(zoomAt(v, at, factor), at);
      expect(after.x).toBeCloseTo(toPage(v, at).x, 9);
      expect(after.y).toBeCloseTo(toPage(v, at).y, 9);
    }
  });

  it('fits a box inside the window', () => {
    const v = fitTo({ left: 0, top: 0, right: 100, bottom: 10 }, 800, 400);
    const [a, b] = [toScreen(v, { x: 0, y: 0 }), toScreen(v, { x: 100, y: 10 })];
    expect(a.x).toBeGreaterThan(0);
    expect(b.x).toBeLessThan(800);
  });

  it('breaks a text into lines that fit, at whole words', () => {
    const widthOf = (text: string): number => text.length * 7;
    const text = 'Clip a channel to a wire to see its voltage here';
    expect(linesThatFit(text, 1000, widthOf)).toEqual([text]);
    const lines = linesThatFit(text, 200, widthOf);
    expect(lines).toEqual(['Clip a channel to a wire to', 'see its voltage here']);
    expect(linesThatFit('Unbreakable', 10, widthOf)).toEqual(['Unbreakable']);
  });

  it('tells a mouse wheel from two fingers', () => {
    const w = new WheelKind();
    const e = (deltaY: number, timeStamp: number, deltaX = 0, deltaMode = 0) => ({ deltaX, deltaY, deltaMode, timeStamp });
    expect(w.isWheel(e(120, 0))).toBe(true);
    expect(w.isWheel(e(3, 0, 0, 1))).toBe(true);
    expect(w.isWheel(e(7.5, 1000))).toBe(false);
    // A fast swipe that happens to look like a click of the wheel.
    expect(w.isWheel(e(100, 1100))).toBe(false);
    expect(w.isWheel(e(100, 5000))).toBe(true);
  });
});

describe('what is under the pointer', () => {
  it('finds pins before parts and parts before wires', () => {
    const e = newEditor();
    const [r1, r2] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0)];
    const w = wire(e, pin(r1, '2'), pin(r2, '1'));
    const scene = sceneOf(e.circuit, defOf);
    expect(hitTest(scene, { x: 2.3, y: 0.2 }, 20)).toMatchObject({ on: 'pin', part: r1, pin: '2' });
    expect(hitTest(scene, { x: 0.2, y: 0.1 }, 20)).toMatchObject({ on: 'part', id: r1 });
    expect(hitTest(scene, { x: 5.2, y: 0.4 }, 20)).toMatchObject({ on: 'wire', id: w, at: { x: 5, y: 0 } });
    expect(hitTest(scene, { x: 5, y: 3 }, 20)).toBeUndefined();
  });

  it('a wire ends on a pin, on a wire or on paper, always on a whole square', () => {
    const e = newEditor();
    const [r1, r2] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0)];
    const w = wire(e, pin(r1, '2'), pin(r2, '1'));
    const scene = sceneOf(e.circuit, defOf);
    expect(landingAt(scene, { x: 2.4, y: 0.3 }, 20)).toMatchObject({ on: 'pin', at: { x: 2, y: 0 } });
    expect(landingAt(scene, { x: 5.3, y: 0.3 }, 20)).toEqual({ on: 'wire', target: { wire: w, at: { x: 5, y: 0 } }, at: { x: 5, y: 0 } });
    expect(landingAt(scene, { x: 5.3, y: 4.4 }, 20)).toEqual({ on: 'paper', target: { at: { x: 5, y: 4 } }, at: { x: 5, y: 4 } });
  });
});

describe('pushing a piece of wire sideways', () => {
  it('moves only that piece and keeps both ends', () => {
    const path = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 5 }, { x: 12, y: 5 }];
    expect(pushSegment(path, 1, { x: 2, y: 3 })).toEqual([{ x: 8, y: 0 }, { x: 8, y: 5 }]);
    expect(pushSegment(path, 0, { x: 2, y: -3 })).toEqual([{ x: 0, y: -3 }, { x: 6, y: -3 }, { x: 6, y: 5 }]);
    expect(pushSegment(path, 2, { x: 0, y: 1 })).toEqual([{ x: 6, y: 0 }, { x: 6, y: 6 }, { x: 12, y: 6 }]);
  });
});

describe('the way of a new wire', () => {
  it('is straight when it can be, and goes round a part that is in the way', () => {
    const e = newEditor();
    add(e, 'resistor', 10, 0);
    const scene = sceneOf(e.circuit, defOf);
    expect(route(scene, { x: 0, y: 6 }, { x: 20, y: 6 }, true)).toEqual([]);
    const round = route(scene, { x: 5, y: 0 }, { x: 15, y: 0 }, true);
    expect(round.length).toBe(2);
    expect(round.every((p) => p.y !== 0)).toBe(true);
  });
});

describe('things put down on each other', () => {
  it('a pin on a pin and a pin on a wire will be joined', () => {
    const e = newEditor();
    const [r1, r2] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 10, 0)];
    const w = wire(e, pin(r1, '2'), pin(r2, '1'));
    const [onPin, onWire] = [add(e, 'resistor', -4, 0), add(e, 'resistor', 5, 2, { turn: 1 })];
    const joins = touching(sceneOf(e.circuit, defOf), new Set([onPin, onWire]), netsOf(e.circuit, defOf, 1));
    expect(joins).toEqual([
      { from: pin(onPin, '2'), to: pin(r1, '1'), at: { x: -2, y: 0 } },
      { from: pin(onWire, '1'), to: { wire: w, at: { x: 5, y: 0 } }, at: { x: 5, y: 0 } },
    ]);
  });

  it('never shorts a part out by joining both its pins to one wire, and never joins twice', () => {
    const e = newEditor();
    const [r1, r2] = [add(e, 'resistor', 0, 0), add(e, 'resistor', 20, 0)];
    wire(e, pin(r1, '2'), pin(r2, '1'));
    const lying = add(e, 'resistor', 10, 0);
    expect(touching(sceneOf(e.circuit, defOf), new Set([lying]), netsOf(e.circuit, defOf, 1))).toEqual([]);
    const beside = add(e, 'resistor', 24, 0);
    e.doc.run('Join', { do: 'add-wire', from: pin(beside, '1'), to: pin(r2, '2') });
    expect(touching(sceneOf(e.circuit, defOf), new Set([beside]), netsOf(e.circuit, defOf, 1))).toEqual([]);
    expect([...e.circuit.wires.values()].some((x) => wirePath(e.circuit, defOf, x).length === 1)).toBe(true);
  });
});

describe('the picture of a part as it is now', () => {
  const part = (type: string, props = {}) => ({ def: defOf(type)!, part: { props } });

  it('shows a closed switch and a held button with their contacts closed', () => {
    const toggle = part('switch');
    expect(toggle.def.symbolOn).toBeDefined();
    expect(symbolNow(toggle.part, toggle.def, false)).toBe(toggle.def.symbol);
    expect(symbolNow({ props: { closed: true } }, toggle.def, false)).toBe(toggle.def.symbolOn);
    const button = part('push-button');
    expect(symbolNow(button.part, button.def, false)).toBe(button.def.symbol);
    expect(symbolNow(button.part, button.def, true)).toBe(button.def.symbolOn);
    // A part without a second picture keeps its one.
    const lamp = part('led');
    expect(symbolNow(lamp.part, lamp.def, true)).toBe(lamp.def.symbol);
  });

  it('finds the small light of a board, inside the board and beside its letter', () => {
    for (const type of ['arduino-uno', 'arduino-nano']) {
      const def = defOf(type)!;
      const lamp = lampOf(def)!;
      const letter = def.symbol.find((shape) => 'text' in shape && shape.text === 'L')!;
      expect('text' in letter && Math.abs(letter.at[0] - lamp.x)).toBeLessThan(1);
      expect(Math.abs(lamp.x)).toBeLessThan(4);
    }
    expect(lampOf(defOf('led')!)).toBeNull();
  });
});

// Boards that only feed a circuit: worked out from the boards as data, so the same pins at the same places.
import { BOARDS } from '@anu/boards';
import { describe, expect, it } from 'vitest';
import { boardsWiring } from '../src/boards-wiring.ts';

const boardOf = (id: string | undefined) => {
  const board = BOARDS.find((b) => b.id === id);
  if (!board) throw new Error(`no board ${id}`);
  return board;
};

describe.each(boardsWiring.map((def) => [def.type, def] as const))('%s', (_, def) => {
  const board = boardOf(def.board);

  it('says that no program runs in it, and names each pin as the board does', () => {
    expect(def.about).toMatch(/wiring only/);
    expect(def.pins.length).toBeGreaterThanOrEqual(12);
    for (const pin of def.pins) {
      const real = board.pins.find((p) => p.id === pin.id);
      expect(real, pin.id).toBeDefined();
      expect(pin.name.startsWith(real?.name ?? '?')).toBe(true);
      const label = def.symbol.find((s) => 'text' in s && s.at[1] === pin.y && Math.sign(s.at[0]) === Math.sign(pin.x));
      expect(label && 'text' in label && label.text).toBe(real?.name);
    }
    expect(def.pins.filter((p) => p.role === 'ground').length).toBeGreaterThan(0);
    expect(def.pins.filter((p) => p.role === 'power').length).toBeGreaterThan(0);
  });

  it('has every leg where its pin is on the real board', () => {
    const body = def.body;
    if (!body) throw new Error('no body');
    if (body.mounts === 'beside') return expect(body.legs).toEqual([]);
    const first = board.pins.find((p) => body.legs.some((l) => l.pin === p.id && l.row === 0 && l.col === 0));
    if (!first) throw new Error('no pin at the first hole');
    for (const leg of body.legs) {
      const [x, y] = [first.x + leg.row * 2.54, first.y + leg.col * 2.54];
      const real = board.pins.find((p) => Math.abs(p.x - x) < 0.05 && Math.abs(p.y - y) < 0.05);
      expect(real, leg.pin).toBeDefined();
      expect(real?.id === leg.pin || real?.chip === board.pins.find((p) => p.id === leg.pin)?.chip, `${leg.pin} at ${leg.col}, ${leg.row}`).toBe(true);
    }
    // It has to leave a free hole beside it on a breadboard of 10 rows with the gap of 3 steps.
    expect(Math.max(...body.legs.map((l) => l.row))).toBeLessThanOrEqual(10);
  });
});

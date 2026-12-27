// The names beside a board that is drawn flat: each with its colour, and what the pin is mostly used for. Millimetres.
import type { BoardDef, BoardPin } from '@anu/contract';
import { svg } from '../core/dom.ts';
import { labelSpots, type PinShape } from './shape.ts';

const HIGH = 2.05;
const LETTER = 1.08;
/** From the edge of everything on the board to the names. */
const AWAY = 3.2;

/** What people look for on a pinout, in as few letters as they know it by. */
const USES: readonly (readonly [RegExp, (found: RegExpExecArray) => string])[] = [
  [/^PWM\b/, () => 'PWM'],
  [/^I2C\d* (SDA|SCL)/, ([, line = '']) => line],
  [/^SPI\d? (MOSI|MISO|SCK|SS|CS|TX|RX)/, ([, line = '']) => line],
  [/^(RX|TX)\b/, ([, line = '']) => line],
  [/^analog input ((?:ADC)?\S*)/, ([, name = '']) => name || 'ADC'],
  [/^(DAC\d?)/, ([, name = '']) => name],
];
const MOST = 3;

export function shortUses({ functions, name }: Pick<BoardPin, 'functions' | 'name'>): string[] {
  const found = functions.flatMap((f) => {
    for (const [what, say] of USES) {
      const fits = what.exec(f);
      if (fits) return [say(fits)];
    }
    return [];
  });
  return [...new Set(found)].filter((use) => use !== name).slice(0, MOST);
}

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** The drawings, and the room they take together with `around`, which is everything of the board. */
export function drawSideNames(board: BoardDef, shapes: readonly PinShape[], around: Box): { readonly parts: SVGElement[]; readonly box: Box } {
  const parts: SVGElement[] = [];
  let box = around;
  const sides = { right: [-1, 0], left: [1, 0], down: [0, -1], up: [0, 1] } as const;
  const spots = new Map(labelSpots(board, shapes).map((spot) => [spot.pin, spot.runs]));
  const taken: Record<keyof typeof sides, number[]> = { right: [], left: [], down: [], up: [] };
  // The outermost pins first: one that stands behind another has its name on the board only.
  const order = shapes
    .map((shape) => ({ ...shape, runs: spots.get(shape.pin.id) ?? 'right' }))
    .map((shape) => ({ ...shape, out: shape.pin.x * sides[shape.runs][0] + shape.pin.y * sides[shape.runs][1] }))
    .sort((a, b) => b.out - a.out || b.half - a.half);
  for (const { pin, runs } of order) {
    const [dx, dy] = sides[runs];
    const along = dx ? pin.y : pin.x;
    if (taken[runs].some((other) => Math.abs(other - along) < HIGH + 0.2)) continue;
    taken[runs].push(along);
    const wide = pin.name.length * LETTER + 1.6;
    const [x, y] = [dx < 0 ? around[0] - AWAY : dx > 0 ? around[2] + AWAY : pin.x, dy < 0 ? around[1] - AWAY : dy > 0 ? around[3] + AWAY : pin.y];
    const [cx, cy] = [x + (dx * wide) / 2, y + (dy * wide) / 2];
    const turn = dy ? `rotate(${90 * dy} ${cx} ${cy})` : null;
    const word = svg('text', { class: 'pinout-word', x: cx, y: cy, transform: turn });
    word.textContent = pin.name;
    const uses = dx ? shortUses(pin).join(' · ') : '';
    const more = svg('text', { class: `pinout-use${dx < 0 ? ' flat-end' : ''}`, x: x + dx * (wide + 0.8), y });
    more.textContent = uses;
    parts.push(
      svg(
        'g',
        { class: 'pinout-pin pinout-mm', 'data-pin': pin.id, 'data-kind': pin.kind },
        svg('path', { class: 'pinout-line', d: `M${pin.x} ${pin.y}L${x} ${y}` }),
        svg('rect', { class: 'pinout-name', x: cx - wide / 2, y: cy - HIGH / 2, width: wide, height: HIGH, rx: 0.45, transform: turn }),
        word,
        ...(uses ? [more] : []),
      ),
    );
    const far = wide + (uses ? 1 + uses.length * LETTER * 0.95 : 0) + 0.5;
    box = [Math.min(box[0], x + dx * far), Math.min(box[1], y + dy * far, cy - HIGH), Math.max(box[2], x + dx * far), Math.max(box[3], y + dy * far, cy + HIGH)];
  }
  return { parts, box };
}

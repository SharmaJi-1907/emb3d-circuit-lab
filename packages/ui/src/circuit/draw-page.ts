// The still part of the picture: paper, grid, wires and symbols. Drawn once and kept until the circuit or the zoom changes.
import type { PartDef, Point, Shape } from '@anu/contract';
import { place } from '@anu/document';
import { shownValue } from '../logic/describe.ts';
import { inside, joinBoxes, type Box } from '../logic/view.ts';
import { symbolBox, symbolNow, type PartView, type Scene } from '../logic/scene.ts';
import type { Colours } from './colours.ts';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FONT = 'system-ui, sans-serif';
const TURN = Math.PI / 2;

export function drawGrid(g: Pen, seen: Box, scale: number, c: Colours): void {
  // Far away, single squares would be noise.
  const every = scale < 7 ? 10 : scale < 12 ? 5 : 1;
  const dot = 1.2 / scale;
  g.fillStyle = c.grid;
  const start = (v: number): number => Math.floor(v / every) * every;
  g.beginPath();
  for (let x = start(seen.left); x <= seen.right; x += every) for (let y = start(seen.top); y <= seen.bottom; y += every) g.rect(x - dot / 2, y - dot / 2, dot, dot);
  g.fill();
  if (every > 1) return;
  g.fillStyle = c.gridStrong;
  g.beginPath();
  const five = (v: number): number => Math.floor(v / 5) * 5;
  for (let x = five(seen.left); x <= seen.right; x += 5) for (let y = five(seen.top); y <= seen.bottom; y += 5) g.rect(x - dot, y - dot, dot * 2, dot * 2);
  g.fill();
}

export function strokePath(g: Pen, path: readonly { x: number; y: number }[]): void {
  path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
}

/** Draws a symbol's strokes with the pen's own colour. Letters are left for `drawWords`, so they never stand on their head. */
export function drawSymbol(g: Pen, part: PartView['part'] | Parameters<typeof place>[0], symbol: readonly Shape[]): void {
  g.save();
  g.translate(part.x, part.y);
  g.rotate(part.turn * TURN);
  if (part.mirror) g.scale(-1, 1);
  for (const shape of symbol) {
    if ('text' in shape) continue;
    g.beginPath();
    if ('line' in shape) {
      for (let i = 0; i + 1 < shape.line.length; i += 2) g.lineTo(shape.line[i]!, shape.line[i + 1]!);
      if (shape.closed) g.closePath();
    } else if ('circle' in shape) g.arc(shape.circle[0], shape.circle[1], shape.circle[2], 0, Math.PI * 2);
    else {
      const [x, y, r, from, to] = shape.arc;
      g.arc(x, y, r, (from * Math.PI) / 180, (to * Math.PI) / 180);
    }
    if ('fill' in shape && shape.fill) g.fill();
    g.stroke();
  }
  g.restore();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const shape of symbol) {
    if (!('text' in shape)) continue;
    const at = place(part, { x: shape.at[0], y: shape.at[1] });
    g.font = `500 ${shape.size ?? 0.7}px ${FONT}`;
    g.fillText(shape.text, at.x, at.y);
  }
}

const LETTERS = 0.66;

/** Where the name and the value go: above and below a wide symbol, to the right of a tall one. */
function spots({ box, part, def }: PartView, both: boolean): { align: CanvasTextAlign; name: Point; value: Point } {
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const pins = def?.pins.map((p) => place(part, p)) ?? [];
  const tall = pins.length > 1 && box.bottom - box.top > box.right - box.left;
  if (!tall && pins.length !== 1) return { align: 'center', name: { x, y: box.top - 0.72 }, value: { x, y: box.bottom + 0.78 } };
  const beside = box.right + 0.35;
  return { align: 'left', name: { x: beside, y: y - (both ? 0.45 : 0) }, value: { x: beside, y: y + 0.45 } };
}

function drawNames(g: Pen, view: PartView, c: Colours): void {
  const value = view.def ? shownValue(view.part, view.def) : 'unknown part';
  const at = spots(view, value !== '' || METERS.has(view.part.type));
  g.textBaseline = 'middle';
  g.textAlign = at.align;
  g.font = `600 ${LETTERS}px ${FONT}`;
  g.fillStyle = c.label;
  g.fillText(view.part.label, at.name.x, at.name.y);
  g.font = `400 ${LETTERS}px ${FONT}`;
  g.fillStyle = c.value;
  if (value) g.fillText(value, at.value.x, at.value.y);
}

/** Meters show what they measure where other parts show their value. */
export const METERS: ReadonlyMap<string, 'V' | 'A'> = new Map([['voltmeter', 'V'], ['ammeter', 'A']]);

export function drawMeter(g: Pen, view: PartView, text: string, c: Colours): void {
  const { align, value } = spots(view, true);
  g.textBaseline = 'middle';
  g.textAlign = align;
  g.font = `700 0.85px ${FONT}`;
  g.fillStyle = c.join;
  g.fillText(text, value.x, value.y);
}

export interface PageLook {
  readonly scale: number;
  readonly colours: Colours;
  /** Whether a push button is held down now. */
  held(part: string): boolean;
  /** The name of the program on a board, or undefined when it has none. */
  program(part: string): string | undefined;
}

/** Says which program a board holds, in the free middle of its symbol below its name. */
function drawProgram(g: Pen, { part, def }: PartView, name: string, c: Colours): void {
  if (!def) return;
  const top = symbolBox(def).top;
  const [word, text] = [place(part, { x: 0, y: top + 2.25 }), place(part, { x: 0, y: top + 3 })];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `400 0.5px ${FONT}`;
  g.fillStyle = c.value;
  g.fillText('Program', word.x, word.y);
  g.font = `600 0.6px ${FONT}`;
  g.fillStyle = c.label;
  let shown = name || 'no name';
  // The pin names stand left and right of it.
  while (shown.length > 1 && g.measureText(shown).width > 4.4) shown = `${shown.slice(0, -2)}…`;
  g.fillText(shown, text.x, text.y);
}

/** Everything that stands still. The pen is already moved so that one unit is one square. */
export function drawPage(g: Pen, scene: Scene, seen: Box, look: PageLook): void {
  const { scale, colours: c } = look;
  drawGrid(g, seen, scale, c);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Thin and even, as on a printed schematic: about a pixel and a half at any zoom, and never a hairline when zoomed far in.
  const line = Math.max(0.07, 1.5 / scale);
  g.lineWidth = line;
  g.strokeStyle = c.wire;
  g.beginPath();
  for (const { path } of scene.wires) strokePath(g, path);
  g.stroke();
  for (const view of scene.parts) {
    if (!seesBox(seen, view.box)) continue;
    g.strokeStyle = c.symbol;
    g.fillStyle = c.symbol;
    g.lineWidth = line;
    if (view.def) drawSymbol(g, view.part, symbolNow(view.part, view.def, look.held(view.part.id)));
    else drawUnknown(g, view);
    if (scale >= 9) drawNames(g, view, c);
    const program = view.def?.board === undefined ? undefined : look.program(view.part.id);
    if (program !== undefined && scale >= 9) drawProgram(g, view, program, c);
  }
  drawDots(g, scene, seen, look);
}

const seesBox = (seen: Box, box: Box): boolean => box.right > seen.left - 6 && box.left < seen.right + 6 && box.bottom > seen.top - 3 && box.top < seen.bottom + 3;

function drawUnknown(g: Pen, { box }: PartView): void {
  g.setLineDash([0.3, 0.25]);
  g.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  g.setLineDash([]);
}

/** A full dot is a connection. An open ring is a pin or a wire end with nothing on it. */
function drawDots(g: Pen, scene: Scene, seen: Box, { scale, colours: c }: PageLook): void {
  const line = Math.max(0.06, 1.2 / scale);
  const full: [number, number][] = [];
  const open: [number, number][] = [];
  for (const { at, joined } of scene.pins) if (inside(seen, at, 1) && !joined) open.push([at.x, at.y]);
  for (const { junction, wires } of scene.junctions) if (inside(seen, junction, 1)) (wires > 1 ? full : open).push([junction.x, junction.y]);
  g.fillStyle = c.wire;
  g.beginPath();
  for (const [x, y] of full) g.moveTo(x, y), g.arc(x, y, 0.17, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = c.open;
  g.fillStyle = c.paper;
  g.beginPath();
  for (const [x, y] of open) g.moveTo(x + 0.17, y), g.arc(x, y, 0.17, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

/** A part with its name and value: what is written beside it has to be in sight as well. The width is a fair guess, no pen needed. */
function written(view: PartView): Box {
  const value = view.def ? shownValue(view.part, view.def) : 'unknown part';
  const at = spots(view, value !== '' || METERS.has(view.part.type));
  const long = Math.max(view.part.label.length, value.length) * LETTERS * 0.6;
  const left = at.align === 'left' ? at.name.x : at.name.x - long / 2;
  return {
    left: Math.min(view.box.left, left),
    right: Math.max(view.box.right, left + long),
    top: Math.min(view.box.top, at.name.y - LETTERS / 2),
    bottom: Math.max(view.box.bottom, at.value.y + LETTERS / 2),
  };
}

export const sceneBox = (scene: Scene): Box | undefined =>
  joinBoxes([
    ...scene.parts.map(written),
    ...scene.junctions.map(({ junction: j }) => ({ left: j.x, right: j.x, top: j.y, bottom: j.y })),
    ...scene.wires.flatMap((w) => w.path.map((p) => ({ left: p.x, right: p.x, top: p.y, bottom: p.y }))),
  ]);

/** The colour a part glows in: its own colour if it has one, else white. */
export function lightOf(def: PartDef | undefined, props: Readonly<Record<string, unknown>>): string {
  const prop = def?.props.find((p) => p.key === 'colour');
  return String(props.colour ?? prop?.default ?? 'white');
}

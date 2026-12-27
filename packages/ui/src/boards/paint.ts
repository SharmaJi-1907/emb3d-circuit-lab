// Pictures made in code for the 3D model: the print on top of a board, the marking of a chip, the glow of a light.
// Nothing is loaded from a file: the window's rules allow no pictures or fonts from outside.
import type { BoardDef, Solid } from '@anu/contract';
import type { Palette } from './look.ts';
import { freeSpot, LABEL_HIGH, labelSpots, lookOf, MIN_ROOM, nameTurn, printTurn, type LabelSpot, type PinShape } from './shape.ts';

const FONT = 'system-ui, "Segoe UI", "Noto Sans", sans-serif';
/** The longest side of a picture, in dots. */
const LARGEST = 2048;

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas');
  [el.width, el.height] = [Math.max(2, Math.round(width)), Math.max(2, Math.round(height))];
  return [el, el.getContext('2d')!];
}

/** Text of a height that fits a room: its size in dots. */
function fit(c: CanvasRenderingContext2D, text: string, high: number, room: number, weight = 600): number {
  c.font = `${weight} ${high}px ${FONT}`;
  const wide = c.measureText(text).width;
  const size = wide > room ? (high * room) / wide : high;
  c.font = `${weight} ${size}px ${FONT}`;
  return size;
}

/** The top of the board: its colour, the metal rings of the pins and holes, the outlines of the parts, and the printed names in the colour `silk`. */
export function paintTop(board: BoardDef, shapes: readonly PinShape[], palette: Palette, mask: string, silk: string): HTMLCanvasElement {
  const [w, d] = board.size;
  const k = Math.min(40, LARGEST / Math.max(w, d));
  const [el, c] = canvas(w * k, d * k);
  c.fillStyle = mask;
  c.fillRect(0, 0, el.width, el.height);

  // A real board is never one flat colour: the copper under the paint shows as a faint grain.
  c.fillStyle = silk;
  c.globalAlpha = 0.018;
  let seed = 7;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) c.fillRect(random() * el.width, random() * el.height, (1 + random() * 5) * k * 0.3, k * 0.12);
  c.globalAlpha = 1;

  const disc = (x: number, y: number, r: number, colour: string): void => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(x * k, y * k, r * k, 0, Math.PI * 2);
    c.fill();
  };
  for (const hole of board.holes) disc(hole.x, hole.y, hole.d / 2 + 0.3, palette.edge);
  for (const { pin, style, half } of shapes) {
    disc(pin.x, pin.y, half * 0.75, palette.gold);
    if (style === 'pad') disc(pin.x, pin.y, half * 0.35, palette.dark);
  }

  // The outline that is printed round a part.
  c.strokeStyle = silk;
  c.lineWidth = 0.13 * k;
  board.solids.forEach((solid, i) => {
    const look = lookOf(board, i);
    if ((solid.z ?? 0) !== 0 || look === 'socket' || look === 'plug') return;
    c.save();
    c.translate(solid.at[0] * k, solid.at[1] * k);
    c.rotate(((solid.angle ?? 0) * Math.PI) / 180);
    c.beginPath();
    if ('round' in solid) c.arc(0, 0, (solid.round / 2 + 0.3) * k, 0, Math.PI * 2);
    else c.rect((-solid.box[0] / 2 - 0.3) * k, (-solid.box[1] / 2 - 0.3) * k, (solid.box[0] + 0.6) * k, (solid.box[1] + 0.6) * k);
    c.stroke();
    c.restore();
  });

  const spots = labelSpots(board, shapes);
  c.fillStyle = silk;
  c.textBaseline = 'middle';
  for (const spot of spots) printLabel(c, spot, k);

  const free = freeSpot(board, spots);
  if (free) {
    const [l, t, r, b] = free;
    const turn = nameTurn(free);
    const [long, short] = turn ? [b - t, r - l] : [r - l, b - t];
    c.save();
    c.translate(((l + r) / 2) * k, ((t + b) / 2) * k);
    c.rotate((turn * Math.PI) / 180);
    c.textAlign = 'center';
    fit(c, board.name, Math.min(4.2, short * 0.55) * k, (long - 1.5) * k, 700);
    c.fillText(board.name, 0, 0);
    c.restore();
  }
  return el;
}

function printLabel(c: CanvasRenderingContext2D, spot: LabelSpot, k: number): void {
  // Too little room for a name that can be read: the real board prints none there either.
  if (spot.room < MIN_ROOM) return;
  c.save();
  c.translate(spot.x * k, spot.y * k);
  if (spot.runs === 'down') c.rotate(Math.PI / 2);
  if (spot.runs === 'up') c.rotate(-Math.PI / 2);
  c.textAlign = spot.runs === 'left' ? 'right' : 'left';
  fit(c, spot.text, LABEL_HIGH * 0.92 * k, spot.room * k);
  c.fillText(spot.text, 0, 0);
  c.restore();
}

/** What is printed on top of a chip or a metal cover, on a see-through ground. The picture is turned with the part. */
export function paintMarking(solid: Solid & { readonly box: readonly [number, number] }, text: string, ink: string): HTMLCanvasElement {
  const [w, d] = solid.box;
  const k = Math.min(64, 1024 / Math.max(w, d));
  const [el, c] = canvas(w * k, d * k);
  const turn = ((printTurn(solid) - (solid.angle ?? 0)) * Math.PI) / 180;
  const [long, short] = Math.abs(Math.sin(turn)) > 0.7 ? [d, w] : [w, d];
  c.translate(el.width / 2, el.height / 2);
  c.rotate(turn);
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  fit(c, text, Math.min(short * 0.34, 2.4) * k, long * 0.8 * k);
  c.fillText(text, 0, 0);
  return el;
}

/** A soft round glow, white: the light that uses it gives it its colour. */
export function paintGlow(): HTMLCanvasElement {
  const size = 128;
  const [el, c] = canvas(size, size);
  const fade = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, alpha] of [[0, 1], [0.2, 0.7], [0.5, 0.22], [1, 0]] as const) fade.addColorStop(at, `rgb(255 255 255 / ${alpha})`);
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
  return el;
}

/** The name tag that stands over the picked pin. Answers with the picture and how wide it is for its height. */
export function paintTag(text: string, palette: Palette): [HTMLCanvasElement, number] {
  const high = 64;
  const [, measure] = canvas(2, 2);
  measure.font = `700 ${high * 0.58}px ${FONT}`;
  const wide = Math.ceil(measure.measureText(text).width + high * 0.7);
  const [el, c] = canvas(wide, high);
  c.fillStyle = palette.tag;
  c.beginPath();
  c.roundRect(1, 1, wide - 2, high - 2, high * 0.22);
  c.fill();
  c.strokeStyle = palette.tagInk;
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = palette.tagInk;
  c.font = `700 ${high * 0.58}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, wide / 2, high / 2 + 2);
  return [el, wide / high];
}

/** The ground the board lies on: lighter under the board, fading into the background. */
export function paintFloor(palette: Palette): HTMLCanvasElement {
  const size = 256;
  const [el, c] = canvas(size, size);
  c.fillStyle = palette.sky;
  c.fillRect(0, 0, size, size);
  const fade = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, palette.floor);
  fade.addColorStop(1, palette.sky);
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
  return el;
}

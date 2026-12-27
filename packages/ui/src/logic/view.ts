// Where the page is on the screen. All pure sums.
import type { Point } from '@anu/contract';

/** `x`, `y`: where square 0,0 is, in screen pixels. `scale`: pixels for each square. */
export interface View extends Point {
  readonly scale: number;
}
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Pixels for each square at 100 %. */
export const SQUARE = 20;
export const MIN_SCALE = 3;
export const MAX_SCALE = 80;

export const toPage = (v: View, p: Point): Point => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale });
export const toScreen = (v: View, p: Point): Point => ({ x: v.x + p.x * v.scale, y: v.y + p.y * v.scale });
export const rounded = (p: Point): Point => ({ x: Math.round(p.x) + 0, y: Math.round(p.y) + 0 });

/** Zooms and keeps the point under the pointer where it is. */
export function zoomAt(v: View, at: Point, factor: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const k = scale / v.scale;
  return { x: at.x - (at.x - v.x) * k, y: at.y - (at.y - v.y) * k, scale };
}

/** Shows the whole box with some air round it, never larger than `most`. */
export function fitTo(box: Box, width: number, height: number, most = SQUARE * 1.5): View {
  const [w, h] = [box.right - box.left + 4, box.bottom - box.top + 4];
  const scale = Math.min(most, Math.max(MIN_SCALE, Math.min(width / w, height / h)));
  return { x: width / 2 - ((box.left + box.right) / 2) * scale, y: height / 2 - ((box.top + box.bottom) / 2) * scale, scale };
}

export const joinBoxes = (boxes: readonly Box[]): Box | undefined =>
  boxes.length
    ? {
        left: Math.min(...boxes.map((b) => b.left)),
        top: Math.min(...boxes.map((b) => b.top)),
        right: Math.max(...boxes.map((b) => b.right)),
        bottom: Math.max(...boxes.map((b) => b.bottom)),
      }
    : undefined;

export const boxOf = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
});

export const inside = (b: Box, p: Point, pad = 0): boolean => p.x >= b.left - pad && p.x <= b.right + pad && p.y >= b.top - pad && p.y <= b.bottom + pad;

/**
 * Tells a mouse wheel (zoom) from two fingers on a touchpad (pan). A wheel goes in whole clicks, straight up or down;
 * fingers give small or uneven steps, and a gesture that began with fingers stays one.
 */
export class WheelKind {
  private fingersUntil = -1;

  isWheel(e: { deltaX: number; deltaY: number; deltaMode: number; timeStamp: number }): boolean {
    if (e.deltaMode !== 0) return true;
    const clicks = e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY);
    if (clicks && e.timeStamp > this.fingersUntil) return true;
    this.fingersUntil = e.timeStamp + 400;
    return false;
  }
}

/** A text as lines of whole words that are no wider than `room`. */
export function linesThatFit(text: string, room: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`;
    if (lines.length && widthOf(longer) <= room) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

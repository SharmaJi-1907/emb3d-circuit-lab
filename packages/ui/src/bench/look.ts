// The colours of the bench. A breadboard and its wires are real things, so their colours are the same in both themes
// and stand here; the room round them and the marks follow the window's style sheet.
import type { WireColour } from './plan.ts';

/** The plastic of a breadboard and what is printed on it. */
export const BOARD_COLOURS = {
  plastic: '#f0eee8',
  side: '#e4e1d8',
  gap: '#d8d5cc',
  gapEdge: '#c6c2b7',
  groove: '#d3d0c6',
  /** The slope round a hole: its shaded and its lit side. */
  rimShade: '#b3aea2',
  rimLight: '#e3e0d7',
  /** Inside a hole: deep down, and the metal clip that shows a little. */
  hole: '#17181b',
  clip: '#55575d',
  print: '#5d594f',
  plus: '#d63a35',
  minus: '#2f6fd0',
} as const;

/** The plastic sleeve of each jumper wire. */
export const WIRE_COLOURS: Readonly<Record<WireColour, string>> = {
  black: '#2b2d33',
  red: '#d8362f',
  yellow: '#e8a31a',
  green: '#2f9e5b',
  blue: '#3277d6',
  purple: '#8b4fc6',
  orange: '#e06a1b',
  white: '#d6d8dd',
  teal: '#2aa7a7',
  pink: '#c2478e',
};

/** The bare end of a jumper wire. */
export const WIRE_METAL = '#c9ccd2';

/**
 * What the style sheet decides: the room, the marks on what is picked, wrong or being moved, and how dark a black wire
 * is (a little lighter in a dark room, or it could not be seen).
 */
const STAGE = { middle: '--bench-middle', edge: '--bench-edge', pick: '--bench-pick', warn: '--bench-warn', allowed: '--bench-allowed', refused: '--bench-refused', black: '--bench-black-wire' } as const;
export type StageColours = Readonly<Record<keyof typeof STAGE, string>>;

export function readStage(el: Element): StageColours {
  const style = getComputedStyle(el);
  return Object.fromEntries(Object.entries(STAGE).map(([name, variable]) => [name, style.getPropertyValue(variable).trim()])) as StageColours;
}

/** The room: lighter in the middle, so the bench stands in a pool of light. */
export function paintRoom(colours: StageColours): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = 256;
  const c = el.getContext('2d', { willReadFrequently: true });
  if (!c) return el;
  const fade = c.createRadialGradient(128, 118, 0, 128, 128, 180);
  fade.addColorStop(0, colours.middle);
  fade.addColorStop(1, colours.edge);
  c.fillStyle = fade;
  c.fillRect(0, 0, 256, 256);
  return el;
}

// Canvas colours, read from the design tokens once for each theme.
import { themeChanged } from '../app/theme.ts';

const NAMES = {
  paper: '--paper',
  grid: '--grid',
  gridStrong: '--grid-strong',
  symbol: '--symbol',
  wire: '--wire',
  label: '--text',
  value: '--text-soft',
  open: '--pin-open',
  pick: '--accent',
  join: '--join',
  voltsLow: '--volts-low',
  voltsZero: '--volts-zero',
  voltsHigh: '--volts-high',
  floating: '--volts-none',
  flow: '--flow',
  channel1: '--channel-1',
  channel2: '--channel-2',
  channel3: '--channel-3',
  channel4: '--channel-4',
  onChannel: '--on-channel',
  screen: '--screen',
  screenGrid: '--screen-grid',
  screenText: '--screen-text',
} as const;

export type Colours = Readonly<Record<keyof typeof NAMES, string>>;

let known: Colours | undefined;
themeChanged.on(() => {
  known = undefined;
  scale = undefined;
  glows.clear();
});

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function colours(): Colours {
  known ??= Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [key, token(name)])) as Colours;
  return known;
}

type Rgb = [number, number, number];

/** Lets the browser read the colour, so a token may be written in any way CSS allows. */
function rgb(colour: string): Rgb {
  const g = new OffscreenCanvas(1, 1).getContext('2d')!;
  g.fillStyle = colour;
  g.fillRect(0, 0, 1, 1);
  const [r = 0, gr = 0, b = 0] = g.getImageData(0, 0, 1, 1).data;
  return [r, gr, b];
}

/** Colour steps on each side of zero volts. */
const STEPS = 16;
let scale: string[] | undefined;

/** Which colour step a voltage has. -1: nobody knows. */
export function voltStep(volts: number, most: number): number {
  if (Number.isNaN(volts)) return -1;
  return STEPS + Math.round(Math.max(-1, Math.min(1, volts / most)) * STEPS);
}

export function voltColours(): readonly string[] {
  if (scale) return scale;
  const c = colours();
  const [low, zero, high] = [rgb(c.voltsLow), rgb(c.voltsZero), rgb(c.voltsHigh)];
  scale = Array.from({ length: 2 * STEPS + 1 }, (_, i) => {
    const t = (i - STEPS) / STEPS;
    const end = t < 0 ? low : high;
    // The square root makes a small voltage look clearly different from zero.
    const k = Math.sqrt(Math.abs(t));
    return `rgb(${zero.map((z, n) => Math.round(z + (end[n]! - z) * k)).join(' ')})`;
  });
  return scale;
}

const glows = new Map<string, OffscreenCanvas>();

/** A soft round light, made once for each colour. */
export function glowOf(colour: string): OffscreenCanvas {
  const ready = glows.get(colour);
  if (ready) return ready;
  const [r, g, b] = rgb(token(`--light-${colour}`) || token('--light-white'));
  const size = 128;
  const canvas = new OffscreenCanvas(size, size);
  const c = canvas.getContext('2d')!;
  const fade = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, alpha] of [[0, 1], [0.25, 0.75], [0.55, 0.28], [1, 0]] as const) fade.addColorStop(at, `rgb(${r} ${g} ${b} / ${alpha})`);
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
  glows.set(colour, canvas);
  return canvas;
}

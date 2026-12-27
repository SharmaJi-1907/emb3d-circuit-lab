// The bench signal generator: what it puts out.

import type { GeneratorDoc } from './circuit';
import type { Wave } from './sim/wave';

/** Every one's output has this in line with it, ohms. */
export const GENERATOR_OHMS = 50;

/** How little an exponential bends, that's used for a straight line: as a share of the line's height. */
const BEND = 1e-5;

/** Which half of a wave it's in at `t`, counted from the start of time. */
const halfAt = (hz: number, t: number): number => Math.floor(t * 2 * hz + 1e-6);

/** What generator `g` puts out from time `t` on, above `ground` volts, and when that stops being so (never, for a sine). */
export function waveOf(g: GeneratorDoc, ground: number, t: number): { wave: Wave; until: number } {
  const dc = ground + g.offset;
  const amp = g.volts / 2;
  if (!amp) return { wave: { dc, amp: 0, omega: 0, lambda: 0, from: 0 }, until: Infinity };
  if (g.wave === 'sine') return { wave: { dc, amp, omega: 2 * Math.PI * g.hz, lambda: 0, from: 0 }, until: Infinity };
  const half = halfAt(g.hz, t);
  const until = (half + 1) / (2 * g.hz);
  const up = half % 2 === 0;
  if (g.wave === 'square') return { wave: { dc: dc + (up ? amp : -amp), amp: 0, omega: 0, lambda: 0, from: 0 }, until };
  // A straight line, as the start of an exponential far too slow to see bend.
  const from = up ? -amp : amp;
  const size = (2 * from) / BEND;
  return {
    wave: { dc: dc + from - size, amp: size, omega: 0, lambda: BEND * 2 * g.hz, from: half / (2 * g.hz) },
    until,
  };
}

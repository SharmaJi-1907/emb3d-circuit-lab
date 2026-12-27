// Where the camera of the 3D view is: it looks at one point, from a distance, at two angles. Only numbers, no drawing.
// World: x to the right, y up, z towards the viewer. The board lies flat, its top at y = 0.

export type Vec3 = readonly [x: number, y: number, z: number];

export interface Orbit {
  readonly target: Vec3;
  readonly distance: number;
  /** Radians round the upright axis. 0 looks from the front, a quarter turn from the right side. */
  readonly around: number;
  /** Radians down from straight above. 0 looks from the top, a half turn from below. */
  readonly tilt: number;
}

/** `start` shows a board, `part` a small part: from higher up, so that it hides few of its own legs. */
export type ViewName = 'start' | 'part' | 'top' | 'front' | 'back' | 'side' | 'under';

/** Straight above and straight below are allowed: the camera's "up" is worked out, not fixed. */
const TILT = [0, Math.PI] as const;
/** The camera's opening angle, top to bottom, in degrees. Narrow, so a board looks like in a product photo. */
export const FOV = 32;

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export function eyeOf(o: Orbit): Vec3 {
  const flat = Math.sin(o.tilt);
  return add(o.target, [flat * Math.sin(o.around), Math.cos(o.tilt), flat * Math.cos(o.around)], o.distance);
}

/** What is "up" on the screen. From straight above it is the far edge of the board, so the board is seen as in the data. */
export function upOf(o: Orbit): Vec3 {
  const steep = Math.cos(o.tilt);
  return [-steep * Math.sin(o.around), Math.sin(o.tilt), -steep * Math.cos(o.around)];
}

/** What is "right" on the screen. */
export const rightOf = (o: Orbit): Vec3 => [Math.cos(o.around), 0, -Math.sin(o.around)];

export function turned(o: Orbit, around: number, tilt: number): Orbit {
  return { ...o, around: o.around + around, tilt: Math.min(TILT[1], Math.max(TILT[0], o.tilt + tilt)) };
}

/** `factor` above 1 comes closer. `size`: how big the thing looked at is. */
export function zoomed(o: Orbit, factor: number, size: number): Orbit {
  return { ...o, distance: Math.min(size * 12, Math.max(size * 0.25, o.distance / factor)) };
}

/** Moves the point looked at, by lengths on the screen's own right and up. It stays within `reach` of the middle. */
export function moved(o: Orbit, right: number, up: number, reach: number): Orbit {
  const to = add(add(o.target, rightOf(o), right), upOf(o), up);
  const far = Math.hypot(...to);
  return { ...o, target: far > reach ? [(to[0] * reach) / far, (to[1] * reach) / far, (to[2] * reach) / far] : to };
}

/** The distance from which a ball of this radius fills the picture, for a picture `aspect` times as wide as high. */
export function fitDistance(radius: number, aspect: number): number {
  const half = ((FOV / 2) * Math.PI) / 180;
  const narrow = aspect < 1 ? Math.atan(Math.tan(half) * aspect) : half;
  return radius / Math.sin(narrow);
}

/** The named views of a thing whose middle is `middle` and that fits in a ball of `radius`. */
export function viewOf(name: ViewName, middle: Vec3, radius: number, aspect: number): Orbit {
  const angles: Readonly<Record<ViewName, readonly [around: number, tilt: number]>> = {
    start: [-0.6, 0.85],
    part: [-0.4, 0.68],
    top: [0, 0],
    front: [0, Math.PI / 2],
    back: [Math.PI, Math.PI / 2],
    side: [Math.PI / 2, Math.PI / 2],
    under: [0, Math.PI],
  };
  const [around, tilt] = angles[name];
  return { target: middle, distance: fitDistance(radius, aspect) * 1.02, around, tilt };
}

/** Part of the way from one view to another, the short way round. `t` from 0 to 1. */
export function between(a: Orbit, b: Orbit, t: number): Orbit {
  const k = t * t * (3 - 2 * t);
  const mix = (x: number, y: number): number => x + (y - x) * k;
  const turn = Math.atan2(Math.sin(b.around - a.around), Math.cos(b.around - a.around));
  return {
    target: [mix(a.target[0], b.target[0]), mix(a.target[1], b.target[1]), mix(a.target[2], b.target[2])],
    distance: mix(a.distance, b.distance),
    around: a.around + turn * k,
    tilt: mix(a.tilt, b.tilt),
  };
}

export const sameView = (a: Orbit, b: Orbit): boolean =>
  Math.abs(a.distance - b.distance) < 1e-6 &&
  Math.abs(a.tilt - b.tilt) < 1e-6 &&
  Math.abs(Math.atan2(Math.sin(b.around - a.around), Math.cos(b.around - a.around))) < 1e-6 &&
  a.target.every((v, i) => Math.abs(v - b.target[i]!) < 1e-6);

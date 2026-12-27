// What every part model is made of. A model is put together from simple pieces; the still ones are melted into one
// mesh for each kind of surface (their colours are kept in the corners), so a part costs the graphics card a few
// goes instead of fifty. Only what glows, turns or shows something stays a piece of its own.
import type { Body, PartDef, PropValue, Shown } from '@anu/contract';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type Object3D,
} from 'three';
import { C } from './colours.ts';

/** One hole of a breadboard, millimetres. */
export const PITCH = 2.54;
/** How far a leg goes into a breadboard. */
export const LEG = 3;

/** The kinds of surface. Every still piece has one of these and any colour. */
export type Finish = 'matte' | 'satin' | 'gloss' | 'metal';
/** Turned about x, then y, then z, in radians. */
export type Turn3 = readonly [x: number, y: number, z: number];
type Place = readonly [x: number, y: number, z: number];
/** Stands a flat plate up so that it faces the viewer. */
export const UPRIGHT: Turn3 = [Math.PI / 2, 0, 0];
/** One degree, for turning things. */
export const RAD = Math.PI / 180;

/** What a part is doing now. */
export interface PartState {
  /** 0 to 1. */
  readonly glow: number;
  readonly shown: Shown | null;
  readonly degrees: number;
  /** A button that is held down. */
  readonly pressed: boolean;
  /** The power is on. Without it nothing says so, and a board's power light stays dark. */
  readonly on?: boolean;
}

/** Where a leg enters the breadboard, in millimetres. */
export interface LegPlace {
  readonly pin: string;
  readonly x: number;
  readonly z: number;
}

/** What a model is asked to be. */
export interface Ask {
  readonly def: PartDef;
  readonly body: Body;
  readonly legs: readonly LegPlace[];
  /** The middle of the legs. */
  readonly cx: number;
  readonly cz: number;
  /** From the first leg to the last: how far, and the turn about y that points +x along it. */
  readonly span: number;
  readonly heading: number;
  /** The body in millimetres: along, across, high. */
  readonly long: number;
  readonly wide: number;
  readonly high: number;
  /** The user's value, or the default. */
  value(key: string): PropValue | undefined;
  number(key: string, or: number): number;
  text(key: string, or: string): string;
  flag(key: string, or: boolean): boolean;
}

/** What a model can do after it is built. */
export interface Acts {
  /** Shows what the part is doing. Never makes anything new. Answers whether anything looks different. */
  live?(state: PartState): boolean;
  /** The props that change how it looks. Without it: all of them. */
  readonly looks?: readonly string[];
  /** One of those props changed. True: shown without a new model. */
  change?(ask: Ask): boolean;
}

export type Maker = (kit: Kit, ask: Ask) => Acts | void;
export type Makers = Readonly<Record<string, Maker>>;

/** A light: a clear body that shines, with a soft halo around it. */
export interface Lamp {
  /** 0 to 1. Answers whether it changed. */
  set(level: number): boolean;
  /** The colour of the body and of its light. */
  tint(colour: number): void;
  /** The colour of its light only: for a clear body that can shine in any colour. */
  shine(colour: number): void;
}

/** Many small lights drawn in one go: segments, dots, pixels. */
export interface Lamps {
  /** A light shaped like a box, or with `round` like a coin lying flat. Answers its number. */
  add(w: number, h: number, d: number, x: number, y: number, z: number, turn?: Turn3, round?: boolean): number;
  /** One more box that belongs to the light added last: the two dots of a colon are one light. */
  also(w: number, h: number, d: number, x: number, y: number, z: number): void;
  /** Red, green and blue from 0 to 1. */
  paint(index: number, r: number, g: number, b: number): void;
  /** After painting: show it. */
  done(): void;
}

/** A small screen that is drawn on. `ctx` is null where nothing can be painted (in the tests). */
export interface Screen {
  readonly ctx: CanvasRenderingContext2D | null;
  readonly wide: number;
  readonly high: number;
  changed(): void;
}

export interface PrintOptions {
  readonly ink?: number;
  /** The height of the letters as a part of the height of the plate. */
  readonly size?: number;
  readonly turn?: Turn3;
  readonly bold?: boolean;
  readonly align?: 'left' | 'center' | 'right';
}

interface Batch {
  readonly place: number[];
  readonly normal: number[];
  readonly colour: number[];
  readonly index: number[];
}

/** Where canvases can be painted. Not in the tests, which have no page. */
export const PAINTS = typeof document !== 'undefined';
const FONT = '"DejaVu Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

const FINISHES: Readonly<Record<Finish, readonly [rough: number, metal: number]>> = { matte: [0.82, 0], satin: [0.48, 0], gloss: [0.18, 0], metal: [0.34, 1] };
/** Without a room to mirror, metal would be black: then it is drawn as a shiny paint. */
const PAINTED_METAL = 0.3;
let room = false;
const finishes = new Map<Finish, MeshStandardMaterial>();
const shapes = new Map<string, BufferGeometry>();
let haloPicture: CanvasTexture | null = null;

function finishOf(finish: Finish): MeshStandardMaterial {
  let made = finishes.get(finish);
  if (!made) {
    const [roughness, metal] = FINISHES[finish];
    made = new MeshStandardMaterial({ vertexColors: true, roughness, metalness: metal && !room ? PAINTED_METAL : metal });
    finishes.set(finish, made);
  }
  return made;
}

export const mirroring = (): boolean => room;

/** Whether the scene has a room that metal can mirror (an environment map). */
export function mirrors(on: boolean): void {
  room = on;
  const metal = finishes.get('metal');
  if (metal) metal.metalness = on ? FINISHES.metal[1] : PAINTED_METAL;
}

/** A shape that many parts share. It lives until `freeShared`. */
export function shared<G extends BufferGeometry>(key: string, make: () => G): G {
  let made = shapes.get(key);
  if (!made) shapes.set(key, (made = make()));
  return made as G;
}

export const unitBox = (): BufferGeometry => shared('box', () => new BoxGeometry(1, 1, 1));
/** Upright, radius 1, height 1. */
export const unitRod = (): BufferGeometry => shared('rod', () => new CylinderGeometry(1, 1, 1, 28));
export const unitBall = (): BufferGeometry => shared('ball', () => new SphereGeometry(1, 24, 16));

function halo(): CanvasTexture | null {
  if (!PAINTS) return null;
  if (haloPicture) return haloPicture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.25, 'rgba(255,255,255,0.42)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return (haloPicture = new CanvasTexture(canvas));
}

/** Frees everything that models share. Models made before must be disposed first. */
export function freeShared(): void {
  for (const m of finishes.values()) m.dispose();
  finishes.clear();
  for (const g of shapes.values()) g.dispose();
  shapes.clear();
  haloPicture?.dispose();
  haloPicture = null;
}

const point = new Vector3();
const normal = new Vector3();
const normals = new Matrix3();
const tint = new Color();
const ONE = new Vector3(1, 1, 1);

function melt(batch: Batch, geometry: BufferGeometry, matrix: Matrix4, colour: number): void {
  const [places, ways, index] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getIndex()];
  const base = batch.place.length / 3;
  normals.getNormalMatrix(matrix);
  tint.set(colour);
  for (let i = 0; i < places.count; i++) {
    point.fromBufferAttribute(places, i).applyMatrix4(matrix);
    normal.fromBufferAttribute(ways, i).applyMatrix3(normals).normalize();
    batch.place.push(point.x, point.y, point.z);
    batch.normal.push(normal.x, normal.y, normal.z);
    batch.colour.push(tint.r, tint.g, tint.b);
  }
  const count = index ? index.count : places.count;
  // A mirrored piece has its triangles the wrong way round.
  const flip = matrix.determinant() < 0;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
    batch.index.push(base + a, base + (flip ? c : b), base + (flip ? b : c));
  }
}

const matrixOf = (x: number, y: number, z: number, turn?: Turn3, scale: Vector3 = ONE): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), turn ? new Quaternion().setFromEuler(new Euler(turn[0], turn[1], turn[2])) : new Quaternion(), scale);

const AXES = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] } as const satisfies Record<string, Turn3>;

interface Whole {
  readonly batches: Map<Finish, Batch>;
  readonly owned: { dispose(): void }[];
  readonly pins: Map<string, Vector3>;
}

/** Builds one model. Lengths are millimetres, y is up; see `PartModel` for where a part's origin is. */
export class Kit {
  readonly paints = PAINTS;
  private readonly whole: Whole;
  private readonly base: Matrix4;
  /** What moving pieces of this frame are put in. */
  readonly group: Object3D;

  constructor(whole?: Whole, base = new Matrix4(), group: Object3D = new Group()) {
    this.whole = whole ?? { batches: new Map(), owned: [], pins: new Map() };
    this.base = base;
    this.group = group;
  }

  get pins(): Map<string, Vector3> {
    return this.whole.pins;
  }

  /** The same kit, moved and turned about y: what is built with it is placed from there. */
  frame(x: number, y: number, z: number, turnY = 0): Kit {
    const local = matrixOf(x, y, z, [0, turnY, 0]);
    const group = new Group();
    group.position.set(x, y, z);
    group.rotation.y = turnY;
    this.group.add(group);
    return new Kit(this.whole, this.base.clone().multiply(local), group);
  }

  /** Any shape as a still piece. The shape itself is only read. */
  shape(finish: Finish, colour: number, geometry: BufferGeometry, x = 0, y = 0, z = 0, turn?: Turn3, scale?: Place): void {
    let batch = this.whole.batches.get(finish);
    if (!batch) this.whole.batches.set(finish, (batch = { place: [], normal: [], colour: [], index: [] }));
    melt(batch, geometry, this.base.clone().multiply(matrixOf(x, y, z, turn, scale ? new Vector3(...scale) : ONE)), colour);
  }

  /** A block with its middle at x, y, z. */
  box(finish: Finish, colour: number, w: number, h: number, d: number, x: number, y: number, z: number, turn?: Turn3): void {
    this.shape(finish, colour, unitBox(), x, y, z, turn, [w, h, d]);
  }

  /** A cylinder with its middle at x, y, z. `top`: the radius of its far end, for a cone. `along`: the way it points. */
  rod(finish: Finish, colour: number, r: number, h: number, x: number, y: number, z: number, o: { readonly top?: number; readonly along?: 'x' | 'y' | 'z'; readonly sides?: number } = {}): void {
    const turn = AXES[o.along ?? 'y'];
    if (o.top === undefined && !o.sides) return this.shape(finish, colour, unitRod(), x, y, z, turn, [r, h, r]);
    this.shape(finish, colour, new CylinderGeometry(o.top ?? r, r, h, o.sides ?? 28), x, y, z, turn);
  }

  /** A ball, or with `squash` an egg. */
  ball(finish: Finish, colour: number, r: number, x: number, y: number, z: number, squash: Place = [1, 1, 1]): void {
    this.shape(finish, colour, unitBall(), x, y, z, undefined, [r * squash[0], r * squash[1], r * squash[2]]);
  }

  /** A round wire through the points, with soft bends. */
  wire(finish: Finish, colour: number, points: readonly Place[], r: number): void {
    const line = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'catmullrom', 0.3);
    this.shape(finish, colour, new TubeGeometry(line, Math.max(2, (points.length - 1) * 6), r, 8), 0, 0, 0);
  }

  /** A tinned leg straight down into the breadboard from height `top`. */
  leg(x: number, z: number, top: number, r = 0.25): void {
    this.rod('metal', C.tin, r, top + LEG, x, (top - LEG) / 2, z, { sides: 8 });
  }

  /** A flat stamped leg, like those of a chip or a switch. `w` along x. */
  blade(x: number, z: number, top: number, w = 0.5, d = 0.25): void {
    this.box('metal', C.tin, w, top + LEG, d, x, (top - LEG) / 2, z);
  }

  /** Where a wire meets this pin. */
  pin(id: string, x: number, y: number, z: number): void {
    this.whole.pins.set(id, new Vector3(x, y, z).applyMatrix4(this.base));
  }

  /** A piece that stays its own: it moves, glows or carries a picture. */
  moving<T extends Object3D>(piece: T): T {
    this.group.add(piece);
    return piece;
  }

  /** Freed with the model. */
  own<T extends { dispose(): void }>(thing: T): T {
    this.whole.owned.push(thing);
    return thing;
  }

  /** A piece of one plain colour that can be moved afterwards. Its shape is shared, its material is its own. */
  piece(finish: Finish, colour: number, geometry: BufferGeometry, x = 0, y = 0, z = 0): Mesh<BufferGeometry, MeshStandardMaterial> {
    const [roughness, metal] = FINISHES[finish];
    const mesh = new Mesh(geometry, this.own(new MeshStandardMaterial({ color: colour, roughness, metalness: metal && !room ? PAINTED_METAL : metal })));
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    return this.moving(mesh);
  }

  /** A clear body that can shine, with a halo of `reach` millimetres around `glowAt`. */
  lamp(geometry: BufferGeometry, colour: number, x: number, y: number, z: number, reach: number, glowAt: Place = [x, y, z], turn?: Turn3): Lamp {
    const material = this.own(new MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0, roughness: 0.16, transparent: true, opacity: 0.86 }));
    const body = new Mesh(geometry, material);
    body.position.set(x, y, z);
    if (turn) body.rotation.set(turn[0], turn[1], turn[2]);
    this.moving(body);
    const picture = halo();
    const light = picture ? new Sprite(this.own(new SpriteMaterial({ map: picture, color: colour, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))) : null;
    if (light) {
      light.position.set(glowAt[0], glowAt[1], glowAt[2]);
      light.visible = false;
      this.moving(light);
    }
    let now = 0;
    return {
      set(level) {
        const next = Math.min(1, Math.max(0, level));
        if (Math.abs(next - now) < 0.004) return false;
        now = next;
        material.emissiveIntensity = 2.2 * next;
        if (light) {
          light.visible = next > 0.02;
          light.material.opacity = 0.75 * next;
          light.scale.setScalar(reach * (0.3 + 0.7 * next));
        }
        return true;
      },
      tint(next) {
        material.color.set(next);
        this.shine(next);
      },
      shine(next) {
        material.emissive.set(next);
        light?.material.color.set(next);
      },
    };
  }

  /** Small lights that are drawn together. They are dark until painted. */
  lamps(): Lamps {
    const batch: Batch = { place: [], normal: [], colour: [], index: [] };
    const first: number[] = [];
    const geometry = this.own(new BufferGeometry());
    this.moving(new Mesh(geometry, this.own(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))));
    let colours: BufferAttribute | null = null;
    return {
      add: (w, h, d, x, y, z, turn, round) => {
        first.push(batch.place.length / 3);
        if (round) melt(batch, shared('coin', () => new CylinderGeometry(0.5, 0.5, 1, 14)), matrixOf(x, y, z, turn, new Vector3(w, h, d)), C.off);
        else melt(batch, unitBox(), matrixOf(x, y, z, turn, new Vector3(w, h, d)), C.off);
        colours = null;
        return first.length - 1;
      },
      also(w, h, d, x, y, z) {
        melt(batch, unitBox(), matrixOf(x, y, z, undefined, new Vector3(w, h, d)), C.off);
        colours = null;
      },
      paint(index, r, g, b) {
        colours ??= build();
        const from = first[index];
        if (from === undefined) return;
        const to = first[index + 1] ?? colours.count;
        for (let i = from; i < to; i++) colours.setXYZ(i, r, g, b);
      },
      done() {
        (colours ??= build()).needsUpdate = true;
      },
    };
    function build(): BufferAttribute {
      const made = new Float32BufferAttribute(batch.colour, 3);
      geometry.setAttribute('position', new Float32BufferAttribute(batch.place, 3));
      geometry.setAttribute('normal', new Float32BufferAttribute(batch.normal, 3));
      geometry.setAttribute('color', made);
      geometry.setIndex(batch.index);
      return made;
    }
  }

  /** A plate that is painted once: `draw` gets a clear canvas of `w` × `d` millimetres, lying flat with its top away from the viewer. */
  paint(w: number, d: number, x: number, y: number, z: number, draw: (ctx: CanvasRenderingContext2D, wide: number, high: number) => void, turn?: Turn3, dotsPerMm = 20): void {
    if (!PAINTS) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(dotsPerMm, 512 / Math.max(w, d));
    canvas.width = Math.max(8, Math.round(w * scale));
    canvas.height = Math.max(8, Math.round(d * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    draw(ctx, canvas.width, canvas.height);
    const picture = this.own(new CanvasTexture(canvas));
    picture.colorSpace = SRGBColorSpace;
    picture.anisotropy = 4;
    const plate = new Mesh(plateShape(), this.own(new MeshStandardMaterial({ map: picture, transparent: true, depthWrite: false, roughness: 0.7 })));
    plate.position.set(x, y, z);
    plate.scale.set(w, 1, d);
    if (turn) plate.rotation.set(turn[0], turn[1], turn[2]);
    this.moving(plate);
  }

  /** Words printed on a plate of `w` × `d` millimetres that lies flat. To stand it up facing the viewer: `turn: [Math.PI / 2, 0, 0]`. */
  print(words: string, w: number, d: number, x: number, y: number, z: number, o: PrintOptions = {}): void {
    this.paint(
      w,
      d,
      x,
      y,
      z,
      (ctx, wide, high) => {
        const lines = words.split('\n');
        const size = (high * (o.size ?? 0.6)) / lines.length;
        const align = o.align ?? 'center';
        ctx.fillStyle = `#${(o.ink ?? C.chipInk).toString(16).padStart(6, '0')}`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.font = `${o.bold === false ? 400 : 600} ${size}px ${FONT}`;
        const from = align === 'left' ? wide * 0.03 : align === 'right' ? wide * 0.97 : wide / 2;
        lines.forEach((line, i) => ctx.fillText(line, from, (high * (i + 0.5)) / lines.length, wide * 0.94));
      },
      o.turn,
    );
  }

  /** A screen of `dots` that lights by itself, `w` × `d` millimetres, lying flat. */
  screen(dots: readonly [wide: number, high: number], w: number, d: number, x: number, y: number, z: number, turn?: Turn3): Screen {
    const canvas = PAINTS ? document.createElement('canvas') : null;
    const ctx = canvas?.getContext('2d') ?? null;
    if (!canvas || !ctx) return { ctx: null, wide: dots[0], high: dots[1], changed: () => undefined };
    canvas.width = dots[0];
    canvas.height = dots[1];
    const picture = this.own(new CanvasTexture(canvas));
    picture.colorSpace = SRGBColorSpace;
    picture.magFilter = NearestFilter;
    const plate = new Mesh(plateShape(), this.own(new MeshBasicMaterial({ map: picture, toneMapped: false })));
    plate.position.set(x, y, z);
    plate.scale.set(w, 1, d);
    if (turn) plate.rotation.set(turn[0], turn[1], turn[2]);
    this.moving(plate);
    return { ctx, wide: dots[0], high: dots[1], changed: () => void (picture.needsUpdate = true) };
  }

  /** Melts the still pieces together. Answers what must be freed with the model. */
  finish(): { dispose(): void }[] {
    for (const [finish, batch] of this.whole.batches) {
      const geometry = this.own(new BufferGeometry());
      geometry.setAttribute('position', new Float32BufferAttribute(batch.place, 3));
      geometry.setAttribute('normal', new Float32BufferAttribute(batch.normal, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(batch.colour, 3));
      geometry.setIndex(batch.index);
      const mesh = new Mesh(geometry, finishOf(finish));
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.whole.batches.clear();
    return this.whole.owned;
  }
}

/** One unit square lying flat, facing up, with the top of its picture away from the viewer. */
const plateShape = (): BufferGeometry => shared('plate', () => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

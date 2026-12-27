// Builds the 3D model of a board from its data. Nothing here knows one board from another:
// a new board in packages/boards gets its model from the same rules.
//
// The data gives the outline, the holes, the pins and a list of solids. The small things that make a board look real
// (legs of chips, the holes of a header, the mouth of a socket) follow from that data by the rules in shape.ts.
// They are drawn for the look and are not measured: the screen says so.
import type { BoardDef } from '@anu/contract';
import {
  AdditiveBlending,
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { ColourName, Look, Surface } from './look.ts';
import { paintGlow, paintMarking, paintTop } from './paint.ts';
import { boundsOf, footprint, headerPins, legsOf, lookOf, mouthOf, outlineOf, PIN_BELOW, PIN_THICK, pinShapes, targetsOf, toWorld, type Box, type PinShape, type Target } from './shape.ts';

export type MaskColour = 'teal' | 'blue' | 'green' | 'black' | 'white';
const MASK: Readonly<Record<MaskColour, ColourName>> = { teal: 'maskTeal', blue: 'maskBlue', green: 'maskGreen', black: 'maskBlack', white: 'maskWhite' };

export interface BoardLight {
  /** The index in the board's `solids`. */
  readonly solid: number;
  /** The board pin that works it, or `power`. */
  readonly from: string;
  /** 0 is dark, 1 is fully lit. */
  level: number;
}

export interface BoardModel {
  readonly board: BoardDef;
  readonly group: Group;
  readonly shapes: readonly PinShape[];
  readonly targets: readonly Target[];
  readonly bounds: Box;
  readonly lights: readonly BoardLight[];
  /** How many separate things the graphics card is given, and how many pieces they hold. */
  readonly draws: number;
  readonly pieces: number;
  /** Frees everything that was made for this board. */
  dispose(): void;
}

/** How wide the metal ring of a bare pad is, for each millimetre of room at its side. */
const PAD = 1.5;
const UP = new Vector3(0, 1, 0);
const WAYS = { left: [-1, 0], top: [0, -1], right: [1, 0], bottom: [0, 1] } as const;

type Unit = 'box' | 'rod' | 'cone';

export function buildBoard(board: BoardDef, look: Look, colour: MaskColour = 'green', sharp = 1): BoardModel {
  const [w, d, thick] = board.size;
  const group = new Group();
  group.name = board.id;
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(thing: T): T => (owned.push(thing), thing);
  const shapes = pinShapes(board);
  const add = (thing: Object3D, shadow = true): void => {
    thing.castShadow = shadow;
    thing.receiveShadow = shadow;
    group.add(thing);
  };

  // Everything made of the three simple shapes is gathered and drawn together, one go for each material.
  const batches = new Map<string, { unit: Unit; surface: Surface; places: Matrix4[] }>();
  const put = (unit: Unit, surface: Surface, place: Matrix4): void => {
    const key = `${unit} ${surface}`;
    const batch = batches.get(key) ?? { unit, surface, places: [] };
    batches.set(key, batch);
    batch.places.push(place);
  };
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(...toWorld(board, x, y, z));
  /** Degrees clockwise, seen from above. */
  const turnedBy = (degrees: number): Quaternion => new Quaternion().setFromAxisAngle(UP, (-degrees * Math.PI) / 180);
  /** A block that stands on height `z`: `wide` along x, `deep` along y, before it is turned. */
  const block = (surface: Surface, x: number, y: number, z: number, wide: number, deep: number, high: number, angle = 0, unit: Unit = 'box'): void =>
    put(unit, surface, new Matrix4().compose(at(x, y, z + high / 2), turnedBy(angle), new Vector3(wide, high, deep)));
  /** A cylinder that lies along a direction on the board. */
  const lying = (surface: Surface, x: number, y: number, z: number, way: readonly [number, number], across: number, long: number): void =>
    put('rod', surface, new Matrix4().compose(at(x, y, z), new Quaternion().setFromUnitVectors(UP, new Vector3(way[0], 0, way[1])), new Vector3(across, long, across)));

  // The board itself, with its holes.
  const outline = new Shape();
  outlineOf(board).forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)));
  outline.closePath();
  for (const hole of board.holes) outline.holes.push(new Path().absarc(hole.x, hole.y, hole.d / 2, 0, Math.PI * 2, true));
  const mask = own(new MeshStandardMaterial({ color: look.palette[MASK[colour]], metalness: 0.1, roughness: 0.4 }));
  const body = own(new ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false, curveSegments: 20 }));
  // Drawn flat with y down; turned so that y points to the viewer and the top of the board is at height 0.
  body.rotateX(Math.PI / 2).translate(-w / 2, 0, -d / 2);
  add(new Mesh(body, [mask, look.material('edge')]));

  if (look.paints) {
    const print = own(new CanvasTexture(paintTop(board, shapes, look.palette, look.palette[MASK[colour]], look.palette[colour === 'white' ? 'silkDark' : 'silk'])));
    print.colorSpace = SRGBColorSpace;
    print.anisotropy = sharp;
    const top = own(new ShapeGeometry(outline, 20));
    const [place, uv, index] = [top.getAttribute('position'), top.getAttribute('uv'), top.getIndex()!];
    for (let i = 0; i < place.count; i++) uv.setXY(i, place.getX(i) / w, 1 - place.getY(i) / d);
    // After the turn it would face down: its triangles are wound the other way round.
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i);
      index.setX(i, index.getX(i + 2));
      index.setX(i + 2, first);
    }
    top.rotateX(Math.PI / 2).translate(-w / 2, 0.012, -d / 2);
    top.computeVertexNormals();
    const printed = new Mesh(top, own(new MeshStandardMaterial({ map: print, metalness: 0.1, roughness: 0.4 })));
    printed.receiveShadow = true;
    group.add(printed);
  }

  // The pins.
  for (const { pin, style, top, bottom, half } of shapes) {
    if (style === 'socket') {
      block('dark', pin.x, pin.y, top - 0.3, 1.05, 1.05, 0.31);
      for (const side of [-0.36, 0.36]) block('gold', pin.x + side, pin.y, top - 0.3, 0.14, 0.8, 0.32);
      // Where its leg is soldered, under the board.
      block('tin', pin.x, pin.y, -thick - 0.4, 1.5, 1.5, 0.4, 0, 'rod');
    } else if (style === 'post') {
      block('gold', pin.x, pin.y, bottom, PIN_THICK, PIN_THICK, top - bottom);
      block('tin', pin.x, pin.y, -thick - 0.4, 1.5, 1.5, 0.4, 0, 'rod');
    } else if (style === 'strip') {
      block('gold', pin.x, pin.y, bottom, PIN_THICK, PIN_THICK, top - bottom);
      block('tin', pin.x, pin.y, 0, 1.7, 1.7, 0.75, 0, 'cone');
    } else block('gold', pin.x, pin.y, 0, half * PAD, half * PAD, 0.05, 0, 'rod');
  }

  // The parts on the board.
  const glow = look.paints && board.solids.some((s) => s.light) ? own(new CanvasTexture(paintGlow())) : null;
  const lights: (BoardLight & { show(level: number): void })[] = [];
  board.solids.forEach((solid, index) => {
    const [x, y] = solid.at;
    const z = solid.z ?? 0;
    const { height: high, material, angle = 0 } = solid;
    const [wide, deep] = 'box' in solid ? solid.box : [solid.round, solid.round];
    const small = Math.min(wide, deep);
    const whole = (surface: Surface = material): void => block(surface, x, y, z, wide, deep, high, angle, 'round' in solid ? 'rod' : 'box');
    const marking = (): void => {
      if (!solid.text || !look.paints || !('box' in solid) || z < 0) return;
      const ink = material === 'chip' ? look.palette.chipInk : look.palette.metalInk;
      const text = own(new CanvasTexture(paintMarking(solid, solid.text, ink)));
      text.colorSpace = SRGBColorSpace;
      text.anisotropy = sharp;
      const plate = new Mesh(own(new PlaneGeometry(wide, deep).rotateX(-Math.PI / 2)), own(new MeshStandardMaterial({ map: text, transparent: true, depthWrite: false, roughness: 0.6 })));
      plate.position.copy(at(x, y, z + high + 0.015));
      plate.quaternion.copy(turnedBy(angle));
      group.add(plate);
    };

    switch (lookOf(board, index)) {
      case 'plug': {
        whole();
        const side = mouthOf(board, solid)!;
        const way = WAYS[side];
        const [l, t, r, b] = footprint(solid);
        const across = way[0] ? b - t : r - l;
        // The middle of the face that looks out over the edge.
        const [fx, fy] = [way[0] ? (way[0] < 0 ? l : r) : x, way[1] ? (way[1] < 0 ? t : b) : y];
        const face = (surface: Surface, part: number, tall: number, out: number): void => {
          const [sx, sy] = way[0] ? [0.4, across * part] : [across * part, 0.4];
          block(surface, fx + way[0] * (out - 0.2), fy + way[1] * (out - 0.2), z + (high * (1 - tall)) / 2, sx, sy, high * tall);
        };
        if (material === 'metal') {
          // A USB socket: a dark mouth with the tongue that carries the contacts.
          face('dark', 0.8, 0.64, 0.03);
          face('white', 0.52, 0.16, 0.12);
        } else {
          // A round power socket with its middle pin.
          const round = Math.min(across, high) * 0.62;
          lying('dark', fx + way[0] * 0.03, fy + way[1] * 0.03, z + high / 2, way, round, 0.4);
          lying('tin', fx + way[0] * 0.1, fy + way[1] * 0.1, z + high / 2, way, round * 0.3, 0.5);
        }
        break;
      }
      case 'header':
        whole();
        for (const [px, py] of headerPins(solid)) block('gold', px, py, z, PIN_THICK, PIN_THICK, high + PIN_BELOW);
        break;
      case 'chip': {
        whole();
        const raised = z > 0.5;
        const long = raised ? 0.45 : 0.6;
        const tall = raised ? high * 0.45 + 0.5 : Math.min(0.5, high * 0.55);
        const foot = raised ? z - 0.5 : z < 0 ? z + high - tall : z;
        const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
        for (const leg of legsOf(solid)) {
          const [lx, ly] = [leg.x + (leg.out[0] * long) / 2, leg.y + (leg.out[1] * long) / 2];
          block('tin', x + lx * cos - ly * sin, y + lx * sin + ly * cos, foot, leg.out[0] ? long : leg.width, leg.out[1] ? long : leg.width, tall, angle);
        }
        marking();
        break;
      }
      case 'button':
        block(material, x, y, z, wide, deep, high * 0.5, angle);
        block('tin', x, y, z + high * 0.5, wide * 0.9, deep * 0.9, high * 0.12, angle);
        block(material, x, y, z + high * 0.62, small * 0.5, small * 0.5, high * 0.38, 0, 'rod');
        break;
      case 'can':
        block('plastic', x, y, z, wide + 0.5, deep + 0.5, Math.min(0.6, high * 0.12));
        whole();
        break;
      case 'light': {
        block(material, x, y, z, wide, deep, high * 0.5, angle);
        const [lw, ld] = wide >= deep ? [wide * 0.62, deep * 0.92] : [wide * 0.92, deep * 0.62];
        if (!solid.light) {
          // Nothing in the data works it, so its colour is not known: a clear lens that stays dark.
          block('clear', x, y, z + high * 0.5, lw, ld, high * 0.5, angle);
          break;
        }
        const tint = look.palette[solid.light.colour];
        const lens = new Mesh(look.box, own(new MeshStandardMaterial({ color: look.palette.clear, emissive: tint, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.9 })));
        lens.position.copy(at(x, y, z + high * 0.75));
        lens.quaternion.copy(turnedBy(angle));
        lens.scale.set(lw, high * 0.5, ld);
        add(lens);
        const halo = glow ? new Sprite(own(new SpriteMaterial({ map: glow, color: tint, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }))) : null;
        if (halo) {
          halo.position.copy(at(x, y, z + high + 0.2));
          halo.visible = false;
          group.add(halo);
        }
        lights.push({
          solid: index,
          from: solid.light.from,
          level: 0,
          show(level) {
            lens.material.emissiveIntensity = level * 3;
            lens.material.opacity = 0.9 + 0.1 * level;
            if (!halo) return;
            halo.visible = level > 0.01;
            halo.material.opacity = Math.min(1, level * 0.85);
            halo.scale.setScalar(Math.max(wide, deep) * (2 + 2.5 * level));
          },
        });
        break;
      }
      default:
        whole();
        marking();
    }
  });

  let pieces = 0;
  const instanced: InstancedMesh[] = [];
  for (const { unit, surface, places } of batches.values()) {
    const mesh = new InstancedMesh(look[unit] as BufferGeometry, look.material(surface), places.length);
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    // A clear lens throws no shadow.
    add(mesh, surface !== 'clear');
    instanced.push(mesh);
    pieces += places.length;
  }

  return {
    board,
    group,
    shapes,
    targets: targetsOf(board, shapes),
    bounds: boundsOf(board, shapes),
    // A light is dark until it is told otherwise. Setting `level` shows it.
    lights: lights.map((light) => ({
      solid: light.solid,
      from: light.from,
      get level() {
        return light.level;
      },
      set level(value: number) {
        light.level = Math.min(1, Math.max(0, value));
        light.show(light.level);
      },
    })),
    draws: group.children.length,
    pieces: pieces + group.children.length - instanced.length,
    dispose() {
      group.clear();
      for (const mesh of instanced) mesh.dispose();
      for (const thing of owned) thing.dispose();
      owned.length = 0;
    },
  };
}

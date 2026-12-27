// A board or a part as the 3D view needs it: its model, where its pins are touched, and what the pointer can be on.
import { Box3, Group, Matrix4, Vector3, type Object3D } from 'three';
import { partModel } from '../models/index.ts';
import { usualProps, type Item } from './items.ts';
import type { Look } from './look.ts';
import { buildBoard, type BoardLight, type MaskColour } from './model.ts';
import type { Vec3 } from './orbit.ts';
import { labelSpots, PITCH, toWorld, waysOut, type Box, type Target } from './shape.ts';

export interface PinSpot {
  readonly id: string;
  /** Where it is touched from above, and from below when it comes out there. */
  readonly top: Vec3;
  readonly bottom: Vec3;
  /** From the pin to where its name may stand, clear of the case. Millimetres. */
  readonly out: Vec3;
}

export interface Model3d {
  readonly object: Object3D;
  readonly pins: readonly PinSpot[];
  readonly targets: readonly Target[];
  readonly bounds: Box;
  readonly lights: readonly BoardLight[];
  readonly pieces: number;
  dispose(): void;
}

const CLEAR_BOARD = 2.5;
const CLEAR_PART = 2.5;

function ofBoard(board: NonNullable<Item['board']>, look: Look, colour: MaskColour, sharp: number): Model3d {
  const { group, shapes, targets, bounds, lights, pieces, dispose } = buildBoard(board, look, colour, sharp);
  const ways = { right: [-CLEAR_BOARD, 0, 0], left: [CLEAR_BOARD, 0, 0], down: [0, 0, -CLEAR_BOARD], up: [0, 0, CLEAR_BOARD] } as const;
  const runs = new Map(labelSpots(board, shapes).map((spot) => [spot.pin, spot.runs]));
  const pins = shapes.map(({ pin, style, top, bottom }): PinSpot => ({
    id: pin.id,
    top: toWorld(board, pin.x, pin.y, top + 0.06),
    bottom: toWorld(board, pin.x, pin.y, style === 'strip' ? bottom : top + 0.06),
    // Its printed name runs into the board, so this one goes the other way.
    out: ways[runs.get(pin.id) ?? 'right'],
  }));
  return { object: group, pins, targets, bounds, lights, pieces, dispose };
}

/** From a pin to just past the edge of the part, so that its name does not lie on the case it stands under. */
function beyond([x, , z]: Vec3, [wx, , wz]: Vec3, { min, max }: Box): Vec3 {
  const far = wx ? (wx > 0 ? max[0] - x : x - min[0]) : wz > 0 ? max[2] - z : z - min[2];
  return [wx * (far + CLEAR_PART), 0, wz * (far + CLEAR_PART)];
}

/** Null for a part that has no body. */
function ofPart(def: NonNullable<Item['def']>): Model3d | null {
  const made = partModel(def, usualProps(def));
  if (!made) return null;
  const object = new Group();
  object.add(made.object);
  // A chip is looked at as its data sheet draws it: the notch at the top and pin 1 at the upper left.
  if (def.body?.shape === 'dip') made.object.applyMatrix4(new Matrix4().makeRotationY(-Math.PI / 2));
  const box = new Box3().setFromObject(object);
  const middle = box.getCenter(new Vector3());
  object.position.set(-middle.x, 0, -middle.z);
  object.updateMatrixWorld(true);
  box.setFromObject(object);
  const bounds: Box = { min: box.min.toArray(), max: box.max.toArray() };
  let pieces = 0;
  made.object.traverse((o) => {
    if ('isMesh' in o) pieces++;
  });
  const ids = [...made.pins.keys()];
  const places = [...made.pins.values()].map((at): Vec3 => made.object.localToWorld(at.clone()).toArray());
  const out = waysOut(places, [0, 0, 0]);
  const pins = ids.map((id, i): PinSpot => ({ id, top: places[i]!, bottom: [places[i]![0], bounds.min[1], places[i]![2]], out: beyond(places[i]!, out[i]!, bounds) }));
  const half = PITCH / 2;
  const [length = 1, width = 1] = def.body?.size ?? [];
  const [w, d] = def.body?.shape === 'dip' ? [width, length] : [length, width];
  const targets: Target[] = [
    ...pins.map(({ id, top: [x, y, z] }): Target => ({ pin: id, box: { min: [x - half, Math.min(bounds.min[1], y - half), z - half], max: [x + half, y + 0.4, z + half] } })),
    // The body itself is only in the way: it has no name to show.
    { box: { min: [-w / 2, 0.5, -d / 2], max: [w / 2, bounds.max[1], d / 2] } },
  ];
  return {
    object,
    pins,
    targets,
    bounds,
    lights: [],
    pieces,
    dispose: () => {
      object.clear();
      made.dispose();
    },
  };
}

export const build3d = (item: Item, look: Look, colour: MaskColour, sharp: number): Model3d | null =>
  item.board ? ofBoard(item.board, look, colour, sharp) : item.def ? ofPart(item.def) : null;

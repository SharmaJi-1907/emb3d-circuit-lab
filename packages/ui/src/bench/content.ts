// What stands on the stage: the breadboards, the parts and the jumper wires of one layout, and the marks on them.
// A new layout changes only what is different, so a part that stays keeps its model.
import type { Part, PartDef } from '@anu/contract';
import {
  Box3,
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type Object3D,
  type Raycaster,
} from 'three';
import { partModel, PITCH, type PartModel, type PartState } from '../models/index.ts';
import { BOARD_SIZE, boardZ, holeAt } from './board.ts';
import { breadboardLook, type BreadboardLook } from './breadboard-mesh.ts';
import { WIRE_COLOURS, type StageColours } from './look.ts';
import { isHoleEnd, type BenchPlan, type Jumper, type Stand, type WireColour, type WireEnd } from './plan.ts';
import type { Stage } from './stage.ts';
import { wireLook, type WireEndAt, type WireLook } from './wire-mesh.ts';

/** What is under the pointer. */
export interface Hit {
  readonly part?: string;
  /** The pin of the part that is nearest, when one is near. */
  readonly pin?: string;
  readonly jumper?: Jumper;
  readonly at: Vector3;
}

/** Where a part is while it is being moved. */
export interface Held {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly allowed: boolean;
}

export type Mark = 'pick' | 'warn' | 'allowed' | 'refused';

interface Thing {
  readonly def: PartDef;
  props: Part['props'];
  model: PartModel;
  stand: Stand;
}

interface Wire {
  readonly jumper: Jumper;
  readonly key: string;
  readonly mesh: Mesh;
}

const TABLE = -BOARD_SIZE[2];
/** Round what is in use, this much of the breadboard is shown too, and never less than this much along and across. */
const ROOM = 10;
const LEAST = [70, 46] as const;
/** A pin counts as pointed at within this many millimetres. */
const NEAR_PIN = 2.2;

/** A small number that is always the same for the same text: wires get their height from it, so one that stays does not jump. */
const hash = (text: string): number => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);

const within = (o: Object3D | null, root: Object3D): boolean => o !== null && (o === root || within(o.parent, root));

export class Content {
  private readonly stage: Stage;
  private readonly group = new Group();
  private readonly boards: Group[] = [];
  private readonly things = new Map<string, Thing>();
  private wires: Wire[] = [];
  private readonly marks = new Map<string, { mark: Mark; fill: Mesh; edge: LineSegments }>();
  private litNets: ReadonlySet<number> = new Set();
  private readonly look: BreadboardLook;
  private readonly wireLook: WireLook;
  private readonly cube = new BoxGeometry(1, 1, 1);
  private readonly edges = new EdgesGeometry(this.cube);
  private readonly sleeves = new Map<string, MeshStandardMaterial>();
  private readonly fills = new Map<Mark, MeshBasicMaterial>();
  private readonly lines = new Map<Mark, LineBasicMaterial>();
  private colours: StageColours;

  constructor(stage: Stage, colours: StageColours) {
    this.stage = stage;
    this.colours = colours;
    this.look = breadboardLook(stage.sharp, !stage.soft);
    this.wireLook = wireLook(!stage.soft);
    stage.scene.add(this.group);
  }

  get partCount(): number {
    return this.things.size;
  }
  get wireCount(): number {
    return this.wires.length;
  }

  /** Shows a layout. `parts`: the circuit's parts; one without a body, or without a stand, is not on the bench. */
  show(plan: BenchPlan, parts: ReadonlyMap<string, Part>, defOf: (type: string) => PartDef | undefined): void {
    while (this.boards.length > plan.boards) this.group.remove(this.boards.pop()!);
    while (this.boards.length < plan.boards) {
      const board = this.look.make(this.boards.length);
      this.boards.push(board);
      this.group.add(board);
    }
    for (const [id, thing] of this.things) {
      const part = parts.get(id);
      if (part && plan.stands.has(id) && defOf(part.type) === thing.def) continue;
      this.forget(id, thing);
    }
    for (const [id, stand] of plan.stands) {
      const part = parts.get(id);
      const def = part && defOf(part.type);
      if (!part || !def) continue;
      let thing = this.things.get(id);
      // Its values changed: the model shows them itself, or a new one is made.
      if (thing && thing.props !== part.props && !thing.model.change(part.props)) {
        this.forget(id, thing);
        thing = undefined;
      }
      if (!thing) {
        const model = partModel(def, part.props);
        if (!model) continue;
        this.group.add(model.object);
        thing = { def, props: part.props, model, stand };
        this.things.set(id, thing);
      }
      thing.props = part.props;
      thing.stand = stand;
      this.put(thing, null);
    }
    this.wire(plan.jumpers);
    for (const id of [...this.marks.keys()]) this.setMark(id, this.things.has(id) ? this.marks.get(id)!.mark : null);
    this.stage.holds(new Box3().setFromObject(this.group).expandByVector(new Vector3(6, 0, 6)).union(new Box3(new Vector3(0, TABLE, 0), new Vector3(0, 14, 0))), this.used());
    this.stage.shadows();
  }

  /** The space that the parts and wires take, with some room round it: an empty bench is the whole first breadboard. */
  private used(): Box3 {
    const box = new Box3();
    for (const id of this.things.keys()) {
      const part = this.boxOf(id);
      if (part) box.union(part);
    }
    for (const w of this.wires) {
      w.mesh.geometry.computeBoundingBox();
      if (w.mesh.geometry.boundingBox) box.union(w.mesh.geometry.boundingBox);
    }
    if (box.isEmpty()) return new Box3(new Vector3(-BOARD_SIZE[0] / 2, TABLE, -BOARD_SIZE[1] / 2), new Vector3(BOARD_SIZE[0] / 2, 6, BOARD_SIZE[1] / 2));
    // One small part alone would be looked at from so close that nobody knows where it is.
    const [middle, size] = [box.getCenter(new Vector3()), box.getSize(new Vector3())];
    const least = new Vector3(Math.max(size.x + ROOM, LEAST[0]), size.y, Math.max(size.z + ROOM, LEAST[1]));
    return new Box3().setFromCenterAndSize(middle, least);
  }

  private forget(id: string, thing: Thing): void {
    this.group.remove(thing.model.object);
    thing.model.dispose();
    this.things.delete(id);
  }

  /** Stands a part where its stand says, or where it is held while being moved. */
  private put(thing: Thing, held: Held | null): void {
    const { stand, model } = thing;
    const at = held ?? (stand.on === 'board' ? holeAt(stand.at) : stand);
    model.object.position.set(at.x, stand.on === 'board' ? 0 : TABLE, at.z);
    model.object.rotation.y = (-(held?.turn ?? stand.turn) * Math.PI) / 2;
    model.object.updateMatrixWorld(true);
  }

  private endOf(end: WireEnd): WireEndAt {
    if (isHoleEnd(end)) {
      const { x, z } = holeAt(end);
      return { at: new Vector3(x, 0, z), inHole: true };
    }
    const thing = this.things.get(end.part);
    if (!thing) return { at: new Vector3(0, TABLE, boardZ(0) + BOARD_SIZE[1]), inHole: false };
    return { at: (thing.model.pins.get(end.pin)?.clone() ?? new Vector3()).applyMatrix4(thing.model.object.matrixWorld), inHole: false };
  }

  private sleeve(colour: WireColour, lit: boolean): MeshStandardMaterial {
    const key = `${colour}${lit ? ' lit' : ''}`;
    let made = this.sleeves.get(key);
    if (!made) {
      made = new MeshStandardMaterial({ color: this.sleeveColour(colour), roughness: 0.42, ...(lit ? { emissive: this.colours.pick, emissiveIntensity: 0.7 } : {}) });
      this.sleeves.set(key, made);
    }
    return made;
  }

  private sleeveColour(colour: WireColour): string {
    return colour === 'black' ? this.colours.black : WIRE_COLOURS[colour];
  }

  private wire(jumpers: readonly Jumper[]): void {
    const old = new Map(this.wires.map((w) => [w.key, w]));
    this.wires = jumpers.map((jumper) => {
      const [a, b] = [this.endOf(jumper.a), this.endOf(jumper.b)];
      const key = `${jumper.id} ${jumper.colour} ${[...a.at.toArray(), ...b.at.toArray()].map((n) => n.toFixed(1)).join(',')}`;
      const kept = old.get(key);
      if (kept) {
        old.delete(key);
        return { ...kept, jumper };
      }
      const mesh = this.wireLook.make(a, b, this.sleeve(jumper.colour, this.litNets.has(jumper.net)), (hash(jumper.id) % 5) * 0.9);
      this.group.add(mesh);
      return { jumper, key, mesh };
    });
    for (const gone of old.values()) {
      this.group.remove(gone.mesh);
      gone.mesh.geometry.dispose();
    }
  }

  /** The space a part takes, from its data sheet size: the models' halos and shadows are left out. */
  boxOf(id: string): Box3 | null {
    const thing = this.things.get(id);
    if (!thing?.def.body) return null;
    const { legs, size, mounts } = thing.def.body;
    const beside = mounts === 'beside';
    const [xs, zs] = beside ? [[0], [0]] : [legs.map((l) => l.col * PITCH), legs.map((l) => -l.row * PITCH)];
    const [cx, cz] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    const box = new Box3(new Vector3(cx - size[0] / 2, 0, cz - size[1] / 2), new Vector3(cx + size[0] / 2, size[2] + (beside ? 0 : 1), cz + size[1] / 2));
    for (let i = 0; i < xs.length; i++) box.expandByPoint(new Vector3(xs[i], 0, zs[i]));
    return box.expandByScalar(0.8).applyMatrix4(thing.model.object.matrixWorld);
  }

  /** Puts a mark round a part, or takes it off with null. */
  setMark(id: string, mark: Mark | null): void {
    const old = this.marks.get(id);
    const box = mark ? this.boxOf(id) : null;
    if (!box || !mark) {
      if (old) this.group.remove(old.fill, old.edge);
      this.marks.delete(id);
      return;
    }
    const made = old ?? { mark, fill: new Mesh(this.cube), edge: new LineSegments(this.edges) };
    if (!old) {
      made.edge.renderOrder = 5;
      this.group.add(made.fill, made.edge);
    }
    made.fill.material = this.fill(mark);
    made.edge.material = this.line(mark);
    for (const o of [made.fill, made.edge]) {
      box.getCenter(o.position);
      box.getSize(o.scale);
    }
    this.marks.set(id, { ...made, mark });
  }

  private fill(mark: Mark): MeshBasicMaterial {
    let made = this.fills.get(mark);
    if (!made) this.fills.set(mark, (made = new MeshBasicMaterial({ color: this.colours[mark], transparent: true, opacity: 0.22, depthWrite: false })));
    return made;
  }
  private line(mark: Mark): LineBasicMaterial {
    let made = this.lines.get(mark);
    // Seen through whatever stands in front, so a picked part is found from every side.
    if (!made) this.lines.set(mark, (made = new LineBasicMaterial({ color: this.colours[mark], depthTest: false, transparent: true })));
    return made;
  }

  /** The marks as they should be now: each part's mark, and the nets whose wires light up. */
  mark(marks: ReadonlyMap<string, Mark>, nets: ReadonlySet<number>): void {
    for (const id of [...this.marks.keys()]) if (!marks.has(id)) this.setMark(id, null);
    for (const [id, mark] of marks) this.setMark(id, mark);
    this.litNets = nets;
    for (const w of this.wires) w.mesh.material = this.sleeve(w.jumper.colour, nets.has(w.jumper.net));
    this.stage.redraw();
  }

  /** Shows a part somewhere else while it is moved, or back where it stands with null. */
  hold(id: string, held: Held | null): void {
    const thing = this.things.get(id);
    if (!thing) return;
    this.put(thing, held);
    this.setMark(id, held ? (held.allowed ? 'allowed' : 'refused') : null);
    this.stage.shadows();
  }

  standOf(id: string): Stand | undefined {
    return this.things.get(id)?.stand;
  }

  /** What each part is doing now. Answers whether anything looks different. */
  live(stateOf: (id: string) => PartState): boolean {
    let changed = false;
    for (const [id, thing] of this.things) if (thing.model.live(stateOf(id))) changed = true;
    return changed;
  }

  hit(ray: Raycaster): Hit | null {
    const targets: Object3D[] = [...this.things.values()].map((t) => t.model.object);
    for (const w of this.wires) targets.push(w.mesh);
    // A halo of light is not something to take hold of.
    const found = ray.intersectObjects(targets, true).find((i) => !('isSprite' in i.object) && i.object.visible);
    if (!found) return null;
    const jumper = this.wires.find((w) => within(found.object, w.mesh))?.jumper;
    if (jumper) return { jumper, at: found.point };
    const owner = [...this.things].find(([, t]) => within(found.object, t.model.object));
    if (!owner) return null;
    const [id, thing] = owner;
    let pin: string | undefined;
    let best = NEAR_PIN;
    for (const [name, at] of thing.model.pins) {
      const far = at.clone().applyMatrix4(thing.model.object.matrixWorld).distanceTo(found.point);
      if (far < best) [pin, best] = [name, far];
    }
    return { part: id, pin, at: found.point };
  }

  /** For the tests: where each part stands, and where it is on the screen. */
  describe(): { readonly parts: string; readonly spots: string; readonly marks: string } {
    const parts: string[] = [];
    const spots: string[] = [];
    for (const [id, { stand }] of this.things) {
      parts.push(stand.on === 'board' ? `${id}@${stand.at.board}:${stand.at.col}${stand.at.row}:${stand.turn}` : `${id}@${stand.x.toFixed(0)},${stand.z.toFixed(0)}:${stand.turn}`);
      const middle = this.boxOf(id)?.getCenter(new Vector3());
      if (middle) spots.push(`${id}=${this.stage.spot(middle).join(',')}`);
    }
    return { parts: parts.join(' '), spots: spots.join(' '), marks: [...this.marks].map(([id, m]) => `${id}=${m.mark}`).join(' ') };
  }

  themed(colours: StageColours): void {
    this.colours = colours;
    for (const [mark, m] of this.fills) m.color.set(colours[mark]);
    for (const [mark, m] of this.lines) m.color.set(colours[mark]);
    for (const [key, m] of this.sleeves) {
      if (key.endsWith(' lit')) m.emissive.set(colours.pick);
      if (key.startsWith('black')) m.color.set(colours.black);
    }
  }

  dispose(): void {
    this.stage.scene.remove(this.group);
    for (const thing of this.things.values()) thing.model.dispose();
    for (const w of this.wires) w.mesh.geometry.dispose();
    for (const m of [...this.sleeves.values(), ...this.fills.values(), ...this.lines.values()]) m.dispose();
    this.look.dispose();
    this.wireLook.dispose();
    this.cube.dispose();
    this.edges.dispose();
  }
}

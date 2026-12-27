// What the pointer and the keyboard do on the page. One gesture at a time, and Esc ends any of them.
//
// While something is dragged the circuit itself does not change: a preview is drawn instead. Letting go does the change
// as one undo step, and Esc only has to throw the preview away.
import type { Circuit, PartDef, Point, Turn } from '@anu/contract';
import { applyChanges, elbow, plan, Refused, type Command } from '@anu/document';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { Signal } from '../core/signal.ts';
import { endName } from '../logic/describe.ts';
import { hitTest, landingAt, nearestEnd, pushSegment, type Hit, type Landing } from '../logic/hit.ts';
import { touching, type Join } from '../logic/joins.ts';
import { route } from '../logic/route.ts';
import { sceneOf, type Scene } from '../logic/scene.ts';
import { boxOf, inside, rounded, type Box } from '../logic/view.ts';

export type Mode =
  | { readonly kind: 'idle' }
  | { readonly kind: 'place'; readonly def: PartDef; readonly turn: Turn; readonly mirror: boolean; readonly at: Point | null; readonly joins: readonly Join[] }
  /** `corners`: what the user clicked. `path`: the whole wire as it would be now. */
  | { readonly kind: 'wire'; readonly start: Landing | null; readonly corners: readonly Point[]; readonly path: readonly Point[]; readonly end: Landing | null; readonly dragged: boolean }
  | { readonly kind: 'probe'; readonly channel: 1 | 2; readonly end: Landing | null }
  | { readonly kind: 'move'; readonly from: Point; readonly by: Point; readonly preview: Circuit | null; readonly joins: readonly Join[] }
  | { readonly kind: 'push'; readonly wire: string; readonly segment: number; readonly from: Point; readonly path: readonly Point[]; readonly bends: readonly Point[] | null; readonly preview: Circuit | null }
  | { readonly kind: 'band'; readonly from: Point; readonly to: Point; readonly keep: ReadonlySet<string> }
  | { readonly kind: 'pan' };

/** What the tools need from the picture. */
export interface Paper {
  readonly scale: number;
  middle(): Point;
  toPage(client: { clientX: number; clientY: number }): Point;
  panBy(dx: number, dy: number): void;
  keepInSight(p: Point): void;
}

const IDLE: Mode = { kind: 'idle' };
const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/** Pixels the pointer may tremble during a click. */
const TREMBLE = 4;
/** After this long without a key, what was moved with the keys has come to rest. */
const REST = 400;

/** What was moved with the keys and may still move on. */
interface Resting {
  readonly moved: ReadonlySet<string>;
  readonly name: string;
  readonly step: string;
  readonly joins: readonly Join[];
  readonly timer: ReturnType<typeof setTimeout>;
}

interface Pressed {
  readonly hit: Hit | undefined;
  readonly at: Point;
  readonly clientX: number;
  readonly clientY: number;
  readonly add: boolean;
  /** A push button that is being held down. */
  readonly holding: string | null;
}

export class Tools {
  /** Something in the picture above the page changed. */
  readonly changed = new Signal();
  /** News for people who cannot see the page. */
  readonly spoke = new Signal<string>();
  /** A slider part was clicked. */
  readonly slide = new Signal<string>();

  mode: Mode = IDLE;
  hover: Hit | undefined;
  /** The keyboard's own pointer. Null while the mouse is used. */
  cursor: Point | null = null;
  /** The pointer on the page, or null when it is somewhere else. */
  pointer: Point | null = null;

  private readonly editor: Editor;
  private readonly live: Live;
  private readonly paper: Paper;
  private pressed: Pressed | null = null;
  private waiting: Resting | null = null;
  /** A change that the keys made here, and not an undo or another screen. */
  private own = false;
  private panFrom: { x: number; y: number; back: Mode } | null = null;

  constructor(editor: Editor, live: Live, paper: Paper) {
    this.editor = editor;
    this.live = live;
    this.paper = paper;
    // A change from outside (undo, delete) in the middle of a drag: what was dragged may be gone.
    editor.changed.on(() => {
      // What waited for its joins is no longer where it was put.
      if (!this.own) this.forget();
      if (this.mode.kind === 'move' || this.mode.kind === 'push') this.set(IDLE);
      else if (this.mode.kind === 'wire' && this.mode.start && !this.stillThere(this.mode.start)) this.set(IDLE);
      this.hover = undefined;
      this.changed.emit();
    });
    editor.replaced.on(() => this.cancel());
    // The user has gone on to something else, so what was moved lies where it should.
    editor.pickedChanged.on(() => this.settle());
  }

  /** The joins that will be made when what was moved with the keys comes to rest. */
  get resting(): readonly Join[] {
    return this.waiting?.joins ?? [];
  }

  /** The circuit to draw: with what is being dragged in its new place. */
  get scene(): Scene {
    const preview = this.mode.kind === 'move' || this.mode.kind === 'push' ? this.mode.preview : null;
    return sceneOf(preview ?? this.editor.circuit, this.editor.defOf);
  }
  private get still(): Scene {
    return sceneOf(this.editor.circuit, this.editor.defOf);
  }

  // Starting something

  startPlacing(def: PartDef, at: Point | null = null): void {
    this.set({ kind: 'place', def, turn: 0, mirror: false, at: null, joins: [] });
    if (at) this.point(at);
    this.spoke.emit(`Placing ${def.name}. Arrow keys move it, Enter puts it down.`);
  }

  startWire(): void {
    this.set({ kind: 'wire', start: null, corners: [], path: [], end: null, dragged: false });
    if (this.cursor) this.point(this.cursor);
  }

  startProbe(channel: 1 | 2): void {
    this.set({ kind: 'probe', channel, end: null });
  }

  /** Stops whatever is going on. Answers false when nothing was. */
  cancel(): boolean {
    const busy = this.mode.kind !== 'idle' || this.pressed !== null;
    if (this.pressed?.holding) this.live.press(this.pressed.holding, false);
    this.pressed = null;
    this.panFrom = null;
    this.set(IDLE);
    return busy;
  }

  turn(): void {
    if (this.mode.kind !== 'place') return this.byKey('Turn', this.editor.gesture('turn'), (step) => this.editor.turn(step));
    this.set({ ...this.mode, turn: ((this.mode.turn + 1) % 4) as Turn });
    this.again();
  }

  mirror(): void {
    if (this.mode.kind !== 'place') return this.byKey('Mirror', this.editor.gesture('mirror'), (step) => this.editor.mirror(step));
    // Mirrored as it lies on the page, the same as for a part that is already there.
    this.set({ ...this.mode, mirror: !this.mode.mirror, turn: ((4 - this.mode.turn) % 4) as Turn });
    this.again();
  }

  // The pointer

  down(e: PointerEvent, panning: boolean): void {
    const at = this.paper.toPage(e);
    this.pointer = at;
    this.cursor = null;
    if (e.button === 1 || (e.button === 0 && panning)) {
      this.panFrom = { x: e.clientX, y: e.clientY, back: this.mode };
      this.set({ kind: 'pan' });
      return;
    }
    if (e.button !== 0) {
      this.cancel();
      return;
    }
    this.settle();
    if (this.mode.kind !== 'idle') {
      this.point(at);
      this.click(at, e.shiftKey);
      return;
    }
    const hit = hitTest(this.still, at, this.paper.scale);
    const button = hit?.on === 'part' && this.live.on && this.controlOf(hit.id) === 'push' ? hit.id : null;
    if (button) this.live.press(button, true);
    this.pressed = { hit, at, clientX: e.clientX, clientY: e.clientY, add: e.shiftKey || e.ctrlKey || e.metaKey, holding: button };
    this.changed.emit();
  }

  move(e: PointerEvent): void {
    if (this.panFrom) {
      this.paper.panBy(e.clientX - this.panFrom.x, e.clientY - this.panFrom.y);
      this.panFrom = { ...this.panFrom, x: e.clientX, y: e.clientY };
      return;
    }
    const at = this.paper.toPage(e);
    this.pointer = at;
    this.cursor = null;
    if (this.pressed && this.mode.kind === 'idle' && Math.hypot(e.clientX - this.pressed.clientX, e.clientY - this.pressed.clientY) > TREMBLE) this.beginDrag(this.pressed);
    this.point(at);
  }

  up(e: PointerEvent): void {
    if (this.panFrom) {
      const { back } = this.panFrom;
      this.panFrom = null;
      this.set(back);
      return;
    }
    const pressed = this.pressed;
    this.pressed = null;
    if (!pressed) return;
    if (pressed.holding) this.live.press(pressed.holding, false);
    const at = this.paper.toPage(e);
    switch (this.mode.kind) {
      case 'idle':
        this.clickOn(pressed.hit, pressed.add);
        break;
      case 'wire': {
        const { start, end } = this.mode;
        // Let go where it began: the user clicks the way instead of dragging it.
        if (start && end && !same(start.at, end.at)) this.finishWire();
        else this.set({ ...this.mode, dragged: false });
        break;
      }
      default:
        this.point(at);
        this.drop();
    }
  }

  leave(): void {
    this.pointer = null;
    this.hover = undefined;
    if (this.mode.kind === 'place') this.set({ ...this.mode, at: null, joins: [] });
    this.changed.emit();
  }

  /** A part dragged out of the library and let go. */
  dropPlaced(): void {
    if (this.mode.kind === 'place' && this.mode.at) this.putPart(false);
    else this.cancel();
  }

  // The keyboard

  /** Arrow keys: they move what is picked, or else the keyboard's pointer. */
  arrow(by: Point): void {
    if (this.mode.kind === 'idle' && !this.cursor && this.editor.picked.size) {
      const ids = [...this.editor.picked];
      this.byKey('Move', `nudge ${ids.join()}`, (step) => this.editor.run('Move', { do: 'move', ids, by }, step) !== null);
      return;
    }
    const from = this.cursor ?? (this.mode.kind === 'place' ? this.mode.at : null) ?? this.middle();
    this.goTo({ x: from.x + by.x, y: from.y + by.y });
  }

  /** A copy of what was copied, joined where it touches. */
  paste(text?: string, at?: Point): void {
    this.put('Paste', (step) => this.editor.paste(text, at, step));
  }

  duplicate(): void {
    this.put('Duplicate', (step) => this.editor.duplicate(step));
  }

  private put(name: string, how: (step: string) => readonly string[]): void {
    this.settle();
    const step = this.editor.gesture('put');
    const ids = how(step);
    if (ids.length) this.join(new Set(ids), name, step);
  }

  /**
   * A move, turn or mirror with the keys. Its pins are not joined at once, or a part that only passes a pin on its way
   * would be tied to it. They are joined when the keys rest, in the same undo step, and marked until then.
   */
  private byKey(name: string, step: string, change: (step: string) => boolean): void {
    const moved = this.movedBy([...this.editor.picked]);
    this.forget();
    this.own = true;
    try {
      if (!change(step)) return;
    } finally {
      this.own = false;
    }
    const joins = touching(this.still, moved, this.live.nets);
    if (joins.length) this.waiting = { moved, name, step, joins, timer: setTimeout(() => this.settle(), REST) };
    this.changed.emit();
  }

  /** Makes the joins that waited for the keys to rest. */
  private settle(): void {
    const waiting = this.waiting;
    if (!waiting) return;
    this.forget();
    this.join(waiting.moved, waiting.name, waiting.step);
  }

  private forget(): void {
    if (!this.waiting) return;
    clearTimeout(this.waiting.timer);
    this.waiting = null;
    this.changed.emit();
  }

  /** Jumps to the next pin, so that nobody has to count squares. */
  nextPin(back: boolean): void {
    const pins = this.still.pins;
    if (!pins.length) return;
    const at = this.cursor;
    const now = at ? pins.findIndex((p) => same(p.at, at)) : -1;
    const next = now < 0 ? (back ? pins.length - 1 : 0) : (now + (back ? -1 : 1) + pins.length) % pins.length;
    if (this.mode.kind === 'idle') this.editor.pick([]);
    this.goTo(pins[next]!.at);
  }

  enter(): void {
    if (this.mode.kind === 'idle' && !this.cursor) {
      const part = this.editor.onlyPart;
      if (part) this.operate(part);
      return;
    }
    const at = this.cursor ?? (this.mode.kind === 'place' ? this.mode.at : null) ?? this.middle();
    if (this.mode.kind === 'idle') {
      const hit = hitTest(this.still, at, this.paper.scale);
      this.clickOn(hit, false);
      if (hit && hit.on !== 'pin') this.cursor = null;
      this.changed.emit();
    } else {
      this.point(at);
      this.click(at, false);
    }
  }

  private middle(): Point {
    return rounded(this.pointer ?? this.paper.middle());
  }

  private goTo(p: Point): void {
    this.cursor = p;
    this.paper.keepInSight(p);
    this.point(p);
    const landing = landingAt(this.still, p, this.paper.scale);
    this.spoke.emit(landing.on === 'paper' ? `Column ${p.x}, row ${p.y}` : this.nameOf(landing));
  }

  /** The words for a place a wire may end. */
  nameOf(landing: Landing): string {
    const { target } = landing;
    if ('part' in target) return endName(this.editor.circuit, this.editor.defOf, target);
    if ('junction' in target) return 'this connection';
    return 'wire' in target ? 'this wire' : 'empty paper';
  }

  // Working it out

  private beginDrag(pressed: Pressed): void {
    const { hit, at, add } = pressed;
    if (pressed.holding) this.live.press(pressed.holding, false);
    if (!hit) {
      this.set({ kind: 'band', from: at, to: at, keep: add ? this.editor.picked : new Set() });
      return;
    }
    const picked = hit.on !== 'pin' && this.editor.picked.has(hit.id);
    if (hit.on === 'wire' && picked && this.editor.picked.size === 1) {
      const path = this.still.wires.find((w) => w.wire.id === hit.id)!.path;
      this.set({ kind: 'push', wire: hit.id, segment: hit.segment, from: rounded(at), path, bends: null, preview: null });
    } else if (hit.on === 'part' || picked) {
      if (!picked) this.editor.pick([hit.id]);
      this.set({ kind: 'move', from: rounded(at), by: { x: 0, y: 0 }, preview: null, joins: [] });
    } else {
      this.beginWire(at, true);
    }
  }

  private beginWire(at: Point, dragged: boolean): void {
    const start = landingAt(this.still, at, this.paper.scale);
    this.set({ kind: 'wire', start, corners: [], path: [start.at], end: start, dragged });
  }

  /** The pointer or the keyboard's cursor is now here. */
  private point(at: Point, turned = false): void {
    const mode = this.mode;
    const { scale } = this.paper;
    switch (mode.kind) {
      case 'idle': {
        const hit = this.pressed ? this.pressed.hit : hitTest(this.still, at, scale);
        this.hover = hit;
        this.changed.emit();
        break;
      }
      case 'place': {
        const to = rounded(at);
        if (mode.at && same(mode.at, to) && !turned) return;
        this.set({ ...mode, at: to, joins: this.joinsForPlacing(mode, to) });
        break;
      }
      case 'wire': {
        const end = landingAt(this.still, at, scale);
        this.set({ ...mode, end, path: mode.start ? this.wirePath(mode.start.at, mode.corners, end.at) : [] });
        break;
      }
      case 'probe':
        this.set({ ...mode, end: landingAt(this.still, at, scale) });
        break;
      case 'move': {
        const by = minus(rounded(at), mode.from);
        if (same(by, mode.by)) return;
        const ids = [...this.editor.picked];
        const preview = this.previewOf({ do: 'move', ids, by });
        if (preview) this.set({ ...mode, by, preview, joins: this.joinsAfter(preview, this.movedBy(ids)) });
        break;
      }
      case 'push': {
        const bends = pushSegment(mode.path, mode.segment, minus(rounded(at), mode.from));
        const preview = this.previewOf({ do: 'set-bends', wire: mode.wire, bends });
        if (preview) this.set({ ...mode, bends, preview });
        break;
      }
      case 'band':
        this.set({ ...mode, to: at });
        this.editor.pick([...mode.keep, ...this.within(boxOf(mode.from, at))]);
        break;
      case 'pan':
        break;
    }
  }

  private again(): void {
    if (this.mode.kind === 'place' && this.mode.at) this.point(this.mode.at, true);
  }

  /** A click while a tool is active. */
  private click(at: Point, more: boolean): void {
    const mode = this.mode;
    if (mode.kind === 'place') this.putPart(more);
    else if (mode.kind === 'probe') {
      const { target } = landingAt(this.still, at, this.paper.scale);
      const end = 'wire' in target ? nearestEnd(this.still, target.wire, target.at) : 'at' in target ? undefined : target;
      if (!end) return this.editor.refused.emit('Click a wire or a pin to measure there.');
      this.set(IDLE);
      this.editor.setProbe(mode.channel, end);
    } else if (mode.kind === 'wire') {
      if (!mode.start) return this.beginWire(at, false);
      const end = mode.end;
      if (!end) return;
      if (end.on !== 'paper') {
        if (mode.corners.length || !same(end.at, mode.start.at)) this.finishWire();
        return;
      }
      // Clicked twice on the same empty spot: the wire ends there.
      const last = mode.corners.at(-1);
      if (last && same(last, end.at)) return this.finishWire();
      if (same(mode.start.at, end.at)) return;
      this.set({ ...mode, corners: [...mode.path.slice(1), end.at].filter((p, i, all) => !i || !same(p, all[i - 1]!)) });
      this.spoke.emit('Corner placed.');
    }
  }

  private clickOn(hit: Hit | undefined, add: boolean): void {
    if (!hit) {
      if (!add) this.editor.pick([]);
      return;
    }
    if (hit.on === 'pin') {
      if (!add) this.beginWire(hit.at, false);
      return;
    }
    const { picked } = this.editor;
    if (add) {
      this.editor.pick(picked.has(hit.id) ? [...picked].filter((id) => id !== hit.id) : [...picked, hit.id]);
      return;
    }
    this.editor.pick([hit.id]);
    // A push button has already done its work while it was held.
    if (hit.on === 'part' && this.live.on && this.controlOf(hit.id) !== 'push') this.operate(hit.id);
  }

  private controlOf(id: string): PartDef['control'] {
    const type = this.editor.circuit.parts.get(id)?.type;
    return type === undefined ? undefined : this.editor.defOf(type)?.control;
  }

  /** Uses a switch, a button or a slider. */
  operate(id: string): void {
    if (!this.live.on) return;
    const control = this.controlOf(id);
    if (control === 'slide') this.slide.emit(id);
    else if (control === 'toggle') {
      const value = this.editor.toggled(id);
      if (value !== undefined) this.editor.operate(id, value);
    } else if (control === 'push') this.live.press(id, true);
  }

  release(id: string): void {
    this.live.press(id, false);
  }

  private drop(): void {
    const mode = this.mode;
    this.set(IDLE);
    if (mode.kind === 'move' && (mode.by.x || mode.by.y)) {
      const ids = [...this.editor.picked];
      const step = this.editor.gesture('move');
      if (this.editor.run('Move', { do: 'move', ids, by: mode.by }, step)) this.join(this.movedBy(ids), 'Move', step);
    } else if (mode.kind === 'push' && mode.bends) {
      this.editor.run('Move wire', { do: 'set-bends', wire: mode.wire, bends: mode.bends });
    }
  }

  private putPart(more: boolean): void {
    if (this.mode.kind !== 'place' || !this.mode.at) return;
    const { def, turn, mirror, at } = this.mode;
    const step = this.editor.gesture('place');
    const name = `Add ${def.name}`;
    const added = this.editor.run(name, { do: 'add-part', type: def.type, at, turn: mirror ? (((4 - turn) % 4) as Turn) : turn }, step);
    const id = added?.find((c) => c.table === 'parts')?.id;
    if (id === undefined) return;
    if (mirror) this.editor.run(name, { do: 'mirror', ids: [id] }, step);
    this.join(new Set([id]), name, step);
    if (more) this.again();
    else this.set(IDLE);
    this.cursor = null;
    this.editor.pick([id]);
    this.spoke.emit(`${this.editor.circuit.parts.get(id)?.label ?? def.name} placed.`);
  }

  private finishWire(): void {
    if (this.mode.kind !== 'wire') return;
    const { start, end, path } = this.mode;
    this.set(IDLE);
    if (!start || !end) return;
    const done = this.editor.run('Draw wire', { do: 'add-wire', from: start.target, to: end.target, bends: path.slice(1, -1) });
    if (done) this.spoke.emit(end.on === 'paper' ? 'Wire ends on empty paper.' : `Joined to ${this.nameOf(end)}.`);
  }

  private wirePath(from: Point, corners: readonly Point[], to: Point): Point[] {
    const last = corners.at(-1) ?? from;
    return elbow([from, ...corners, ...route(this.still, last, to, corners.length === 0), to]);
  }

  /** Joins what was put down to what it touches. One at a time, because each join may cut a wire in two. */
  private join(moved: ReadonlySet<string>, name: string, step: string): void {
    for (let i = 0; i < 100; i++) {
      const [first] = touching(this.still, moved, this.live.nets);
      if (!first || !this.editor.run(name, { do: 'add-wire', from: first.from, to: first.to }, step)) return;
    }
  }

  private joinsAfter(circuit: Circuit, moved: ReadonlySet<string>): Join[] {
    return touching(sceneOf(circuit, this.editor.defOf), moved, this.live.nets);
  }

  private joinsForPlacing(mode: Extract<Mode, { kind: 'place' }>, at: Point): Join[] {
    const id = 'ghost';
    const preview = this.previewOf({ do: 'add-part', type: mode.def.type, at, turn: mode.turn, id });
    const part = preview?.parts.get(id);
    if (!preview || !part) return [];
    const circuit = { ...preview, parts: new Map(preview.parts).set(id, { ...part, mirror: mode.mirror }) };
    return this.joinsAfter(circuit, new Set([id]));
  }

  /** The junctions that move along when a wire is picked count as moved too. */
  private movedBy(ids: readonly string[]): Set<string> {
    const moved = new Set(ids);
    for (const id of ids) {
      const wire = this.editor.circuit.wires.get(id);
      if (wire) for (const end of [wire.a, wire.b]) if ('junction' in end) moved.add(end.junction);
    }
    return moved;
  }

  private previewOf(command: Command): Circuit | null {
    const { circuit, defOf } = this.editor;
    if (this.editor.readOnly) return null;
    try {
      return applyChanges(circuit, plan(circuit, command, defOf, () => 'preview'));
    } catch (error) {
      if (error instanceof Refused) return null;
      throw error;
    }
  }

  /** What lies fully inside the rubber band. */
  private within(box: Box): string[] {
    const has = (p: Point): boolean => inside(box, p);
    const { parts, wires, junctions } = this.still;
    return [
      ...parts.filter((p) => has({ x: p.box.left, y: p.box.top }) && has({ x: p.box.right, y: p.box.bottom })).map((p) => p.part.id),
      ...wires.filter((w) => w.path.length > 1 && w.path.every(has)).map((w) => w.wire.id),
      ...junctions.filter((j) => has(j.junction)).map((j) => j.junction.id),
    ];
  }

  private stillThere({ target }: Landing): boolean {
    const c = this.editor.circuit;
    if ('part' in target) return c.parts.has(target.part);
    if ('junction' in target) return c.junctions.has(target.junction);
    return !('wire' in target) || c.wires.has(target.wire);
  }

  private set(mode: Mode): void {
    this.mode = mode;
    if (mode.kind !== 'idle') this.hover = undefined;
    this.changed.emit();
  }
}

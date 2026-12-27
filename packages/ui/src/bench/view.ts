// The bench at work: it lays the open circuit out, shows it on the stage, and turns what the pointer does into picking,
// moving and using parts. Loaded only when the bench is first shown, because Three.js is large.
import type { BenchPlace, Circuit, PartDef, Shown, Turn } from '@anu/contract';
import { propOf } from '@anu/contract';
import { Plane, Vector3 } from 'three';
import { themeChanged } from '../app/theme.ts';
import { reading } from '../logic/values.ts';
import { footprint, mirrors } from '../models/index.ts';
import { BOARD_SIZE, holeAt, holeNear } from './board.ts';
import { Content, type Hit, type Mark } from './content.ts';
import type { BenchParts } from './index.ts';
import { layoutBench, type RoomOf } from './layout.ts';
import { readStage } from './look.ts';
import { problemOf, type BenchPlan, type Stand } from './plan.ts';
import { makeStage, type StageView } from './stage.ts';
import type { Tip } from './tip.ts';

export interface BenchView {
  /** On the screen or not. Hidden, it works nothing out and draws nothing. */
  show(on: boolean): void;
  view(name: StageView): void;
  zoom(factor: number): void;
  /** Turns the picked parts a quarter where they stand. */
  turn(): void;
  dispose(): void;
}

interface Move {
  readonly id: string;
  readonly stand: Stand;
  /** From the part's own place to where it was taken hold of, on the plane it moves in. */
  readonly grip: Vector3;
  /** A push button that is held down by this press. */
  holding: boolean;
  /** A knob: the value it had, and where the pointer was, when the press began. */
  readonly knob: { readonly from: number; readonly x: number; readonly merge: string } | null;
  place: BenchPlace | null;
  allowed: boolean;
  tried: string;
}

const TABLE = -BOARD_SIZE[2];
/** Dots the pointer travels to turn a knob from one end to the other. */
const KNOB_TRAVEL = 160;

/** Parts keep clear of one another by the room their models really take, not by the size of the body alone. */
const roomOf: RoomOf = (part, def) => footprint(def, part.props);

/** Throws when this computer cannot draw 3D. */
/** `problem`: told in words when a part or a wire has no place on the breadboard, and with an empty text that all is well again. */
export function makeBenchView(canvas: HTMLCanvasElement, tip: Tip, { editor, live, say }: BenchParts, soft: boolean, problem: (text: string) => void): BenchView {
  const room = canvas.parentElement ?? canvas;
  let plan: BenchPlan = layoutBench(editor.circuit, editor.defOf, roomOf);
  let shown = false;
  /** The circuit changed while the bench was hidden. */
  let stale = true;
  let move: Move | null = null;
  let warned = '';

  mirrors(!soft);
  const stage = makeStage(
    canvas,
    {
      hover: (e) => hover(e),
      grab: (e) => grab(e),
      drag: (e) => drag(e),
      drop: (e, dragged, cancelled) => drop(e, dragged, cancelled),
      click: (e) => click(e),
      doubleClick(e) {
        const hit = content.hit(stage.ray(e));
        const box = hit?.part === undefined ? null : content.boxOf(hit.part);
        if (box) stage.focus(box);
        else stage.view('fit');
      },
      key(e) {
        const key = e.key.toLowerCase();
        if (key === 'r') turn();
        else if (key === 'f') stage.view('fit');
        else if (key === '+' || key === '=') stage.zoom(1.25);
        else if (key === '-') stage.zoom(0.8);
        else return false;
        return true;
      },
      drawn: () => describe(),
    },
    soft,
    readStage(room),
  );
  const content = new Content(stage, readStage(room));

  const defOf = (id: string): PartDef | undefined => {
    const part = editor.circuit.parts.get(id);
    return part && editor.defOf(part.type);
  };
  const withPlace = (id: string, place: BenchPlace): Circuit => ({ ...editor.circuit, bench: new Map([...editor.circuit.bench, [id, place]]) });
  const fits = (id: string, place: BenchPlace): boolean => {
    const tried = layoutBench(withPlace(id, place), editor.defOf, roomOf);
    return tried.stands.has(id) && !tried.refused.includes(id);
  };
  const placeOf = (stand: Stand, turn: Turn = stand.turn): BenchPlace =>
    stand.on === 'board' ? { board: stand.at.board, col: stand.at.col, row: stand.at.row, turn } : { x: stand.x, y: stand.z, turn };

  // What is shown

  const marks = (): void => {
    const all = new Map<string, Mark>();
    for (const w of live.frame?.warnings ?? []) for (const id of w.parts) all.set(id, 'warn');
    const nets = new Set<number>();
    for (const id of editor.picked) {
      if (editor.circuit.parts.has(id)) all.set(id, 'pick');
      const wire = editor.circuit.wires.get(id);
      const net = wire && live.nets.of(wire.a);
      if (net !== undefined) nets.add(net);
    }
    content.mark(all, nets);
  };
  const sync = (): void => {
    if (!shown) return void (stale = true);
    stale = false;
    plan = layoutBench(editor.circuit, editor.defOf, roomOf);
    problem(problemOf(plan, (id) => editor.circuit.parts.get(id)?.label ?? id));
    content.show(plan, editor.circuit.parts, editor.defOf);
    marks();
    alive();
  };
  /** What each part is doing now. */
  const alive = (): void => {
    if (!shown) return;
    const frame = live.frame;
    const screens = new Map<string, Shown>(frame?.shown.map((s) => [s.part, s]));
    const turns = new Map(frame?.turned.map((t) => [t.part, t.degrees]));
    const changed = content.live((id) => ({ glow: live.glow(id), shown: screens.get(id) ?? null, degrees: turns.get(id) ?? 0, pressed: live.isPressed(id), on: live.on }));
    const now = (frame?.warnings ?? []).map((w) => w.parts.join()).join(';');
    if (now !== warned) {
      warned = now;
      marks();
    }
    // While the power is on the next change is never far, so these pictures need not be the sharp ones.
    if (changed) stage.redraw(live.on);
  };
  const describe = (): void => {
    const { parts, spots, marks: marked } = content.describe();
    Object.assign(canvas.dataset, {
      parts,
      spots,
      marks: marked,
      boards: String(plan.boards),
      wires: String(content.wireCount),
      refused: plan.refused.join(' '),
      glow: [...editor.circuit.parts.keys()].flatMap((id) => (live.glow(id) > 0.02 ? [`${id}=${live.glow(id).toFixed(2)}`] : [])).join(' '),
    });
  };

  // The pointer

  const inRoom = (e: MouseEvent): readonly [number, number] => {
    const r = room.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const volts = (end: { part: string; pin: string }): string => {
    const v = live.volts(end);
    return live.on && Number.isFinite(v) ? reading(v, 'V') : '';
  };
  /** The pins that a net joins, in words. */
  const joined = (net: number): { readonly text: string; readonly end: { part: string; pin: string } | null } => {
    const ends: { part: string; pin: string; text: string }[] = [];
    for (const item of live.nets.netlist.parts) {
      const [part, def] = [editor.circuit.parts.get(item.id), editor.defOf(item.type)];
      if (!part || !def?.body) continue;
      item.nets.forEach((n, i) => {
        const pin = def.pins[i];
        if (n === net && pin) ends.push({ part: item.id, pin: pin.id, text: `${part.label} ${pin.name}` });
      });
    }
    const first = ends.slice(0, 4).map((e) => e.text);
    return { text: `Joins ${first.join(', ')}${ends.length > 4 ? ` and ${ends.length - 4} more` : ''}`, end: ends[0] ?? null };
  };
  const describeHit = (hit: Hit): readonly [string, string?] | null => {
    if (hit.jumper) {
      const { text, end } = joined(hit.jumper.net);
      const v = end ? volts(end) : '';
      return [`Jumper wire${v ? ` · ${v}` : ''}`, text];
    }
    const part = hit.part === undefined ? undefined : editor.circuit.parts.get(hit.part);
    const def = part && editor.defOf(part.type);
    if (!part || !def) return null;
    const pin = def.pins.find((p) => p.id === hit.pin);
    const v = pin ? volts({ part: part.id, pin: pin.id }) : '';
    return [`${part.label} · ${def.name}`, pin ? `Pin ${pin.name}${v ? ` · ${v}` : ''}` : undefined];
  };
  const hover = (e: PointerEvent | null): void => {
    const hit = e && content.hit(stage.ray(e));
    canvas.dataset.over = hit ? (hit.jumper ? 'wire' : 'part') : '';
    const lines = hit ? describeHit(hit) : null;
    if (e && lines) tip.show(lines, ...inRoom(e));
    else tip.show(null);
  };

  /** Where the line of sight meets the plane a part moves in: the top of the breadboard, or the table. */
  const onPlane = (e: MouseEvent, stand: Stand): Vector3 | null =>
    stage.ray(e).ray.intersectPlane(new Plane(new Vector3(0, 1, 0), stand.on === 'board' ? 0 : -TABLE), new Vector3());

  const grab = (e: PointerEvent): boolean => {
    const hit = content.hit(stage.ray(e));
    const stand = hit?.part === undefined ? undefined : content.standOf(hit.part);
    const def = hit?.part === undefined ? undefined : defOf(hit.part);
    if (hit?.part === undefined || !stand || !def) return false;
    tip.show(null);
    const at = stand.on === 'board' ? holeAt(stand.at) : stand;
    const grip = onPlane(e, stand)?.sub(new Vector3(at.x, 0, at.z)).setY(0) ?? new Vector3();
    const holding = live.on && def.control === 'push';
    if (holding) live.press(hit.part, true);
    const prop = def.props.find((p) => p.key === def.controls);
    const value = prop && propOf(def, editor.circuit.parts.get(hit.part)?.props ?? {}, prop.key);
    const knob = live.on && def.control === 'slide' && typeof value === 'number' ? { from: value, x: e.clientX, merge: editor.gesture('Use') } : null;
    move = { id: hit.part, stand, grip, holding, knob, place: null, allowed: false, tried: '' };
    return true;
  };

  const drag = (e: PointerEvent): void => {
    if (!move) return;
    const { id, stand } = move;
    if (move.holding) {
      live.press(id, false);
      move.holding = false;
    }
    const def = defOf(id);
    const prop = def?.props.find((p) => p.key === def.controls);
    if (move.knob && prop?.kind === 'number') {
      const to = move.knob.from + ((e.clientX - move.knob.x) / KNOB_TRAVEL) * (prop.max - prop.min);
      editor.operate(id, Math.min(prop.max, Math.max(prop.min, to)), move.knob.merge);
      return;
    }
    const at = editor.readOnly ? null : onPlane(e, stand)?.sub(move.grip);
    if (!at) return;
    canvas.dataset.over = 'moving';
    const hole = stand.on === 'board' ? holeNear(at.x, at.z, plan.boards) : null;
    const place: BenchPlace | null = stand.on === 'beside' ? { x: Math.round(at.x), y: Math.round(at.z), turn: stand.turn } : hole && { ...hole, turn: stand.turn };
    const key = JSON.stringify(place);
    if (key !== move.tried) {
      move.tried = key;
      move.place = place;
      move.allowed = place !== null && fits(id, place);
    }
    const spot = hole ? holeAt(hole) : at;
    content.hold(id, { x: spot.x, z: spot.z, turn: stand.turn, allowed: move.allowed });
  };

  const drop = (e: PointerEvent, dragged: boolean, cancelled: boolean): void => {
    const was = move;
    move = null;
    if (!was) return;
    if (was.holding) live.press(was.id, false);
    if (!dragged && !cancelled) return clickPart(was.id, e);
    if (was.knob || was.tried === '') return;
    canvas.dataset.over = '';
    content.hold(was.id, null);
    marks();
    if (cancelled) return;
    if (was.place === null || !was.allowed) return say('It cannot stand there: the holes are taken, another part is in the way, or it would join what is not joined.');
    if (editor.run('Move on the breadboard', { do: 'place-on-bench', part: was.id, place: was.place })) editor.pick([was.id]);
  };

  const pick = (ids: readonly string[], add: boolean): void => editor.pick(add ? [...editor.picked, ...ids] : ids);
  const clickPart = (id: string, e: PointerEvent): void => {
    pick([id], e.shiftKey || e.ctrlKey || e.metaKey);
    if (!live.on || defOf(id)?.control !== 'toggle') return;
    const value = editor.toggled(id);
    if (value !== undefined) editor.operate(id, value);
  };
  const click = (e: PointerEvent): void => {
    const net = content.hit(stage.ray(e))?.jumper?.net;
    // A jumper wire stands for its whole net, so every wire of the net in the drawing is picked.
    const wires = net === undefined ? [] : [...editor.circuit.wires.values()].filter((w) => live.nets.of(w.a) === net).map((w) => w.id);
    pick(wires, wires.length > 0 && (e.shiftKey || e.ctrlKey || e.metaKey));
  };

  const turn = (): void => {
    const ids = [...editor.picked].filter((id) => content.standOf(id));
    if (!ids.length) return say('Pick a part on the breadboard first.');
    const merge = editor.gesture('Turn');
    for (const id of ids) {
      const stand = content.standOf(id);
      if (!stand) continue;
      // A chip over the gap only fits two ways round, so the next turn that fits is taken.
      const next = ([1, 2, 3] as const).map((k) => placeOf(stand, ((stand.turn + k) % 4) as Turn)).find((place) => fits(id, place));
      if (next) editor.run('Turn on the breadboard', { do: 'place-on-bench', part: id, place: next }, merge);
      else say(`${editor.circuit.parts.get(id)?.label ?? 'It'} does not fit there any other way round.`);
    }
  };

  const stops = [
    editor.changed.on((changes) => {
      // Typing code moves nothing on the bench.
      if (changes.length && changes.every((c) => c.table === 'sketch')) return;
      sync();
    }),
    editor.pickedChanged.on(() => shown && marks()),
    live.changed.on(alive),
    live.stateChanged.on(alive),
    themeChanged.on(() => {
      const colours = readStage(room);
      content.themed(colours);
      stage.themed(colours);
    }),
  ];

  return {
    show(on) {
      shown = on;
      if (on && stale) sync();
      else if (on) stage.redraw();
      else tip.show(null);
    },
    view: (name) => stage.view(name),
    zoom: (factor) => stage.zoom(factor),
    turn,
    dispose() {
      for (const stop of stops) stop();
      content.dispose();
      stage.dispose();
    },
  };
}

/** Whether this computer can draw 3D: why not, or whether it does so without a graphics card. */
export function ask3d(): { readonly why: string } | { readonly soft: boolean } {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return { why: 'This computer cannot draw 3D: its graphics are switched off or too old.' };
    const names = context.getExtension('WEBGL_debug_renderer_info');
    const name = names ? String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '';
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return { soft: /swiftshader|llvmpipe|software/i.test(name) };
  } catch {
    return { why: 'This computer cannot draw 3D.' };
  }
}

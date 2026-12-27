// The moving part of the picture: colours for the voltage, dots for the current, lights that glow.
import type { Point } from '@anu/contract';
import { place } from '@anu/document';
import { calmMotion } from '../app/theme.ts';
import type { Live } from '../app/live.ts';
import { meterReading, reading } from '../logic/values.ts';
import { lampOf, type Scene, type WireView } from '../logic/scene.ts';
import { inside, type Box } from '../logic/view.ts';
import { glowOf, voltColours, voltStep, type Colours } from './colours.ts';
import { drawMeter, lightOf, METERS, strokePath } from './draw-page.ts';

/** Squares between two dots. */
const SPACING = 1.6;
/** Below this nothing worth showing flows. */
const LEAST = 1e-6;

/** Squares each second. Ten times the current is one step faster, because currents range from microamps to amps. */
const pace = (amps: number): number => 0.6 + 1.1 * Math.log10(Math.abs(amps) / LEAST);
const dotSize = (amps: number): number => Math.min(0.24, 0.09 + 0.025 * Math.log10(Math.abs(amps) / LEAST));

/** The largest voltage of the colour scale: a round number, and it only shrinks when it is far too big. */
export function scaleTop(volts: Float32Array, now: number): number {
  let most = 0;
  for (const v of volts) if (Math.abs(v) > most) most = Math.abs(v);
  const top = [1, 2, 3, 5, 6, 9, 10, 12, 15, 20, 24, 30, 50, 60, 100, 200, 500, 1000].find((s) => s >= most * 0.999) ?? most;
  return top > now || top < now / 3 ? top : now;
}

export class LiveArt {
  private readonly phases = new Map<string, number>();
  private last = 0;
  top = 1;

  /** Forgets where the dots were. */
  clear(): void {
    this.phases.clear();
    this.last = 0;
    this.top = 1;
  }

  /** Answers whether anything is moving, so that another picture is needed. */
  draw(g: CanvasRenderingContext2D, scene: Scene, live: Live, seen: Box, scale: number, c: Colours, showVolts: boolean): boolean {
    const frame = live.frame;
    if (!frame) return false;
    this.top = scaleTop(frame.volts, this.top);
    drawVolts(g, scene, live, this.top, scale, c);
    drawGlow(g, scene, live, seen);
    drawPressed(g, scene, live, scale, c);
    if (scale >= 9) drawMeters(g, scene, live, c);
    const moving = this.drawFlow(g, scene, live, seen, scale, c, frame.running && !live.paused);
    if (showVolts && scale >= 11) drawVoltLabels(g, scene, live, seen, c);
    return moving;
  }

  private drawFlow(g: CanvasRenderingContext2D, scene: Scene, live: Live, seen: Box, scale: number, c: Colours, running: boolean): boolean {
    const now = performance.now();
    // After a pause the dots go on from where they were.
    const passed = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const calm = calmMotion.matches;
    let any = false;
    g.fillStyle = c.flow;
    g.beginPath();
    for (const view of scene.wires) {
      const amps = live.wireAmps(view.wire.id);
      if (!(Math.abs(amps) >= LEAST)) continue;
      any = true;
      if (calm) {
        arrows(g, view, amps, scale);
        continue;
      }
      const forward = amps > 0;
      let phase = this.phases.get(view.wire.id) ?? 0;
      if (running) phase = (phase + passed * pace(amps)) % SPACING;
      this.phases.set(view.wire.id, phase);
      dots(g, view.path, forward ? phase : SPACING - phase, Math.max(dotSize(amps), 1.3 / scale), seen, scale >= 12);
    }
    g.fill();
    return any && running && !calm;
  }
}

function drawVolts(g: CanvasRenderingContext2D, scene: Scene, live: Live, top: number, scale: number, c: Colours): void {
  const palette = voltColours();
  const byStep = new Map<number, WireView[]>();
  for (const view of scene.wires) {
    const step = voltStep(live.volts(view.wire.a), top);
    const list = byStep.get(step);
    if (list) list.push(view);
    else byStep.set(step, [view]);
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // A little wider than the still wire below, so nothing of it shows at the sides.
  g.lineWidth = Math.max(0.17, 2.2 / scale);
  for (const [step, views] of byStep) {
    g.beginPath();
    for (const { path } of views) strokePath(g, path);
    if (step < 0) {
      // Without a known voltage the wire is dashed: colour is never the only sign. The still wire below is painted over.
      g.strokeStyle = c.paper;
      g.stroke();
      g.setLineDash([0.35, 0.4]);
    }
    g.strokeStyle = step < 0 ? c.floating : palette[step]!;
    g.stroke();
    g.setLineDash([]);
  }
  for (const { junction, wires } of scene.junctions) {
    if (wires < 2) continue;
    const step = voltStep(live.volts({ junction: junction.id }), top);
    g.fillStyle = step < 0 ? c.floating : palette[step]!;
    g.beginPath();
    g.arc(junction.x, junction.y, 0.24, 0, Math.PI * 2);
    g.fill();
  }
}

function drawGlow(g: CanvasRenderingContext2D, scene: Scene, live: Live, seen: Box): void {
  for (const { part, def, box } of scene.parts) {
    const glow = live.glow(part.id);
    if (!(glow > 0.01) || !inside(seen, part, 4)) continue;
    // A board glows where its small light is, and that light is yellow.
    const lamp = def && lampOf(def);
    const { x, y } = lamp ? place(part, lamp) : { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const size = lamp ? 1 + 1.2 * glow : 2.8 + 2.6 * glow;
    g.globalAlpha = Math.min(1, 0.25 + 0.75 * glow);
    g.drawImage(glowOf(lamp ? 'yellow' : lightOf(def, part.props)), x - size / 2, y - size / 2, size, size);
  }
  g.globalAlpha = 1;
}

/** A push button that is held down now. */
function drawPressed(g: CanvasRenderingContext2D, scene: Scene, live: Live, scale: number, c: Colours): void {
  g.strokeStyle = g.fillStyle = c.join;
  g.lineWidth = 2.5 / scale;
  for (const { part, box } of scene.parts) {
    if (!live.isPressed(part.id)) continue;
    g.beginPath();
    g.roundRect(box.left, box.top - 0.3, box.right - box.left, box.bottom - box.top + 0.6, 0.3);
    g.stroke();
    g.globalAlpha = 0.25;
    g.fill();
    g.globalAlpha = 1;
  }
}

function drawMeters(g: CanvasRenderingContext2D, scene: Scene, live: Live, c: Colours): void {
  for (const view of scene.parts) {
    const unit = METERS.get(view.part.type);
    const [plus, minus] = view.def?.pins ?? [];
    if (!unit || !plus || !minus) continue;
    const { id } = view.part;
    // What a real meter shows: the average over the last cycles, and for a wave the RMS value too.
    const now = unit === 'A' ? live.amps(id, plus.id) : live.volts({ part: id, pin: plus.id }) - live.volts({ part: id, pin: minus.id });
    const [mean, rms] = unit === 'A' ? [live.meter(id, 'meanAmps'), live.meter(id, 'rmsAmps')] : [live.meter(id, 'meanVolts'), live.meter(id, 'rmsVolts')];
    drawMeter(g, view, meterReading(Number.isNaN(mean) ? now : mean, rms, unit), c);
  }
}

/** Far away nobody sees whether a dot is round, and a thousand circles cost a lot to draw. */
function dots(g: CanvasRenderingContext2D, path: readonly Point[], start: number, size: number, seen: Box, round: boolean): void {
  let at = start;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    for (; at < length; at += SPACING) {
      const [x, y] = [a.x + dx * at, a.y + dy * at];
      if (x < seen.left || x > seen.right || y < seen.top || y > seen.bottom) continue;
      if (round) {
        g.moveTo(x + size, y);
        g.arc(x, y, size, 0, Math.PI * 2);
      } else g.rect(x - size, y - size, size * 2, size * 2);
    }
    at -= length;
  }
}

/** For people who asked for less motion: arrowheads that stand still. */
function arrows(g: CanvasRenderingContext2D, view: WireView, amps: number, scale: number): void {
  const size = Math.max(0.2 + dotSize(amps), 4 / scale);
  for (let i = 0; i + 1 < view.path.length; i++) {
    const [from, to] = [view.path[i]!, view.path[i + 1]!];
    const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    if (length < 1) continue;
    const way = amps > 0 ? 1 : -1;
    const [dx, dy] = [((to.x - from.x) / length) * way, ((to.y - from.y) / length) * way];
    const [x, y] = [(from.x + to.x) / 2, (from.y + to.y) / 2];
    g.moveTo(x + dx * size, y + dy * size);
    g.lineTo(x - dx * size - dy * size * 0.8, y - dy * size + dx * size * 0.8);
    g.lineTo(x - dx * size + dy * size * 0.8, y - dy * size - dx * size * 0.8);
  }
}

/** One small number for each net, on its longest straight piece of wire. */
function drawVoltLabels(g: CanvasRenderingContext2D, scene: Scene, live: Live, seen: Box, c: Colours): void {
  const best = new Map<number, { a: Point; b: Point; length: number; volts: number }>();
  for (const { wire, path } of scene.wires) {
    const net = live.nets.of(wire.a);
    if (net === undefined) continue;
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (length > (best.get(net)?.length ?? 1.5)) best.set(net, { a, b, length, volts: live.volts(wire.a) });
    }
  }
  g.font = '600 0.62px system-ui, sans-serif';
  g.textBaseline = 'middle';
  for (const { a, b, volts } of best.values()) {
    const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    if (Number.isNaN(volts) || !inside(seen, { x, y })) continue;
    const text = reading(volts, 'V');
    const flat = a.y === b.y;
    g.textAlign = flat ? 'center' : 'left';
    const [tx, ty] = flat ? [x, y - 0.65] : [x + 0.4, y];
    const width = g.measureText(text).width;
    g.fillStyle = c.paper;
    g.globalAlpha = 0.8;
    g.fillRect(flat ? tx - width / 2 - 0.1 : tx - 0.1, ty - 0.4, width + 0.2, 0.8);
    g.globalAlpha = 1;
    g.fillStyle = c.label;
    g.fillText(text, tx, ty);
  }
}

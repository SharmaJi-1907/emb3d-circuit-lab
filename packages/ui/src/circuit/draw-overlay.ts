// Drawn over everything: what is picked, what the pointer is on, and what would happen on letting go.
import type { Circuit, Point } from '@anu/contract';
import { endAt, type DefOf } from '@anu/document';
import type { PinMark } from '../app/editor.ts';
import { partBox, type Scene } from '../logic/scene.ts';
import { boxOf, type Box } from '../logic/view.ts';
import type { Colours } from './colours.ts';
import { drawSymbol, strokePath } from './draw-page.ts';
import type { Mode, Tools } from './tools.ts';

type Pen = CanvasRenderingContext2D;

export function drawOverlay(g: Pen, tools: Tools, picked: ReadonlySet<string>, marked: PinMark | null, defOf: DefOf, scale: number, c: Colours): void {
  const { scene, mode } = tools;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  drawPicked(g, scene, picked, scale, c);
  const pin = marked && endAt(scene.circuit, defOf, marked);
  if (pin) pinMark(g, pin, scale, c);
  drawProbes(g, scene.circuit, defOf, c);
  if (mode.kind === 'idle') drawHover(g, tools, picked, scale, c);
  else drawMode(g, mode, scene, scale, c);
  for (const join of tools.resting) joinMark(g, join.at, scale, c);
  if (tools.cursor) drawCursor(g, tools.cursor, scale, c);
}

const outline = (g: Pen, box: Box, pad: number): void => {
  g.beginPath();
  g.roundRect(box.left - pad, box.top - pad, box.right - box.left + 2 * pad, box.bottom - box.top + 2 * pad, 0.3);
};

function drawPicked(g: Pen, scene: Scene, picked: ReadonlySet<string>, scale: number, c: Colours): void {
  if (!picked.size) return;
  g.strokeStyle = c.pick;
  g.fillStyle = c.pick;
  g.lineWidth = 1.5 / scale;
  for (const { part, box } of scene.parts) {
    if (!picked.has(part.id)) continue;
    outline(g, box, 0.3);
    g.globalAlpha = 0.12;
    g.fill();
    g.globalAlpha = 1;
    g.stroke();
  }
  // Drawn beside the wire on both sides, so its voltage colour can still be seen.
  g.globalAlpha = 0.4;
  g.lineWidth = Math.max(0.55, 7 / scale);
  g.beginPath();
  for (const { wire, path } of scene.wires) if (picked.has(wire.id)) strokePath(g, path);
  g.stroke();
  g.globalAlpha = 1;
  g.lineWidth = 1.8 / scale;
  for (const { junction } of scene.junctions) if (picked.has(junction.id)) ring(g, junction, 0.42);
}

function ring(g: Pen, at: Point, size: number): void {
  g.beginPath();
  g.arc(at.x, at.y, size, 0, Math.PI * 2);
  g.stroke();
}

/** "Here it is": two rings round a pin that was picked on another screen. */
function pinMark(g: Pen, at: Point, scale: number, c: Colours): void {
  g.strokeStyle = c.pick;
  g.lineWidth = Math.max(0.14, 2.4 / scale);
  ring(g, at, Math.max(0.6, 9 / scale));
  ring(g, at, Math.max(1, 15 / scale));
}

/** "This will be joined": a ring with a dot, in its own colour. */
function joinMark(g: Pen, at: Point, scale: number, c: Colours): void {
  g.strokeStyle = c.join;
  g.fillStyle = c.join;
  g.lineWidth = Math.max(0.12, 2.4 / scale);
  ring(g, at, Math.max(0.45, 8 / scale));
  g.beginPath();
  g.arc(at.x, at.y, Math.max(0.18, 3 / scale), 0, Math.PI * 2);
  g.fill();
}

function drawHover(g: Pen, { hover, scene }: Tools, picked: ReadonlySet<string>, scale: number, c: Colours): void {
  if (!hover) return;
  if (hover.on === 'pin' || hover.on === 'junction') return joinMark(g, hover.at, scale, c);
  if (picked.has(hover.id)) return;
  g.strokeStyle = c.pick;
  if (hover.on === 'part') {
    const view = scene.parts.find((p) => p.part.id === hover.id);
    if (!view) return;
    g.globalAlpha = 0.55;
    g.lineWidth = 1.4 / scale;
    outline(g, view.box, 0.3);
    g.stroke();
  } else {
    const view = scene.wires.find((w) => w.wire.id === hover.id);
    if (!view) return;
    g.globalAlpha = 0.25;
    g.lineWidth = Math.max(0.55, 7 / scale);
    g.beginPath();
    strokePath(g, view.path);
    g.stroke();
  }
  g.globalAlpha = 1;
}

function drawMode(g: Pen, mode: Mode, scene: Scene, scale: number, c: Colours): void {
  g.strokeStyle = c.pick;
  g.fillStyle = c.pick;
  g.lineWidth = Math.max(0.12, 1.8 / scale);
  switch (mode.kind) {
    case 'place': {
      if (!mode.at) return;
      const ghost = { ...mode.at, turn: mode.turn, mirror: mode.mirror };
      drawSymbol(g, ghost, mode.def.symbol);
      g.lineWidth = 1.4 / scale;
      g.setLineDash([0.3, 0.25]);
      outline(g, partBox(ghost, mode.def), 0.3);
      g.stroke();
      g.setLineDash([]);
      for (const join of mode.joins) joinMark(g, join.at, scale, c);
      break;
    }
    case 'wire': {
      drawFreePins(g, scene, scale, c);
      g.strokeStyle = c.pick;
      g.fillStyle = c.pick;
      g.beginPath();
      strokePath(g, mode.path);
      g.stroke();
      for (const p of mode.corners) g.fillRect(p.x - 0.18, p.y - 0.18, 0.36, 0.36);
      for (const end of [mode.start, mode.end]) if (end && end.on !== 'paper') joinMark(g, end.at, scale, c);
      if (mode.end?.on === 'paper') {
        g.strokeStyle = c.pick;
        g.lineWidth = 1.5 / scale;
        ring(g, mode.end.at, 0.25);
      }
      break;
    }
    case 'probe':
      if (mode.end && mode.end.on !== 'paper') joinMark(g, mode.end.at, scale, c);
      break;
    case 'move':
      for (const join of mode.joins) joinMark(g, join.at, scale, c);
      break;
    case 'band': {
      const b = boxOf(mode.from, mode.to);
      g.lineWidth = 1.2 / scale;
      g.beginPath();
      g.rect(b.left, b.top, b.right - b.left, b.bottom - b.top);
      g.globalAlpha = 0.1;
      g.fill();
      g.globalAlpha = 1;
      g.stroke();
      break;
    }
  }
}

/** While wiring, every pin shows itself as a place to go. */
function drawFreePins(g: Pen, scene: Scene, scale: number, c: Colours): void {
  g.strokeStyle = c.join;
  g.globalAlpha = 0.6;
  g.lineWidth = 1.4 / scale;
  g.beginPath();
  for (const { at } of scene.pins) g.moveTo(at.x + 0.32, at.y), g.arc(at.x, at.y, 0.32, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
}

/** The oscilloscope's clips: a flag with the channel's number, so the colour is not the only sign. */
function drawProbes(g: Pen, circuit: Circuit, defOf: DefOf, c: Colours): void {
  for (const probe of circuit.probes.values()) {
    const at = endAt(circuit, defOf, probe.at);
    if (!at) continue;
    const colour = probe.channel === 1 ? c.channel1 : c.channel2;
    // Two clips on one pin stand on different sides.
    const side = probe.channel === 1 ? -1 : 1;
    const [x, y] = [at.x + side * 0.95, at.y - 1.15];
    g.strokeStyle = colour;
    g.fillStyle = colour;
    g.lineWidth = 0.14;
    g.beginPath();
    g.moveTo(at.x, at.y);
    g.lineTo(x, y);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 0.55, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = c.onChannel;
    g.font = '700 0.75px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(probe.channel), x, y + 0.04);
  }
}

function drawCursor(g: Pen, at: Point, scale: number, c: Colours): void {
  g.strokeStyle = c.pick;
  g.lineWidth = 2 / scale;
  const [near, far] = [0.35, 1.1];
  g.beginPath();
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    g.moveTo(at.x + x * near, at.y + y * near);
    g.lineTo(at.x + x * far, at.y + y * far);
  }
  g.stroke();
}

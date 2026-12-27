// Draws the oscilloscope's screen. It stays dark in both themes, like the real thing.
import type { ScopeTrace } from '@anu/contract';
import { linesThatFit } from '../logic/view.ts';
import { COLUMNS, ROWS, type ChannelSetup } from '../logic/measure.ts';
import { reading } from '../logic/values.ts';
import type { Colours } from './colours.ts';

export interface ScreenSetup {
  readonly channels: readonly [ChannelSetup, ChannelSetup];
  /** Seconds across the whole screen. */
  readonly window: number;
  readonly trigger: { readonly channel: 1 | 2; readonly level: number } | null;
}

export function drawScreen(g: CanvasRenderingContext2D, width: number, height: number, trace: ScopeTrace | null, setup: ScreenSetup, c: Colours, message: string): void {
  g.fillStyle = c.screen;
  g.fillRect(0, 0, width, height);
  g.strokeStyle = c.screenGrid;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < COLUMNS; i++) line(g, (width * i) / COLUMNS, 0, 0, height);
  for (let i = 1; i < ROWS; i++) line(g, 0, (height * i) / ROWS, width, 0);
  g.globalAlpha = 0.55;
  g.stroke();
  g.globalAlpha = 1;
  // The two middle lines stand out: positions are counted from them.
  g.beginPath();
  line(g, width / 2, 0, 0, height);
  line(g, 0, height / 2, width, 0);
  g.stroke();

  g.font = '600 13px system-ui, sans-serif';
  g.textBaseline = 'middle';
  if (message) {
    g.fillStyle = c.screenText;
    g.textAlign = 'center';
    // On a small screen the words need more than one line.
    const lines = linesThatFit(message, width - 16, (text) => g.measureText(text).width);
    lines.forEach((text, i) => g.fillText(text, width / 2, height / 2 - height / ROWS / 2 + (i - (lines.length - 1) / 2) * 18));
    return;
  }
  const inks = [c.channel1, c.channel2];
  const row = height / ROWS;
  const yOf = (volts: number, s: ChannelSetup): number => height / 2 - (volts / s.voltsPerDivision + s.position) * row;
  setup.channels.forEach((s, i) => {
    const samples = trace?.channels[i];
    if (!trace || !samples?.length) return;
    g.strokeStyle = g.fillStyle = inks[i]!;
    g.lineWidth = 2;
    g.beginPath();
    drawTrace(g, samples, (trace.step / setup.window) * width, width, (v) => Math.max(-9, Math.min(height + 9, yOf(v, s))));
    g.stroke();
    const zero = Math.max(9, Math.min(height - 9, yOf(0, s)));
    // Side by side, because both zeros are often at the same height.
    marker(g, i * 23, zero, String(i + 1), c.screen);
  });
  const t = setup.trigger;
  if (t) {
    const y = yOf(t.level, setup.channels[t.channel - 1]!);
    if (y >= 0 && y <= height) {
      g.strokeStyle = g.fillStyle = inks[t.channel - 1]!;
      g.lineWidth = 1;
      g.setLineDash([4, 5]);
      g.beginPath();
      line(g, 0, y, width, 0);
      g.stroke();
      g.setLineDash([]);
      g.textAlign = 'right';
      g.fillText(`T ${reading(t.level, 'V')}`, width - 6, y < 16 ? y + 10 : y - 9);
    }
  }
}

const line = (g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number): void => {
  g.moveTo(Math.round(x) + 0.5 * Number(!dx), Math.round(y) + 0.5 * Number(!dy));
  g.lineTo(Math.round(x + dx) + 0.5 * Number(!dx), Math.round(y + dy) + 0.5 * Number(!dy));
};

/** A small flag at the left edge that says where 0 V of a channel is. */
function marker(g: CanvasRenderingContext2D, x: number, y: number, text: string, ink: string): void {
  g.beginPath();
  g.moveTo(x, y - 8);
  g.lineTo(x + 14, y - 8);
  g.lineTo(x + 21, y);
  g.lineTo(x + 14, y + 8);
  g.lineTo(x, y + 8);
  g.fill();
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.fillText(text, x + 8, y + 0.5);
}

function drawTrace(g: CanvasRenderingContext2D, samples: Float32Array, stepX: number, width: number, y: (volts: number) => number): void {
  let drawing = false;
  if (stepX >= 0.5) {
    for (let i = 0; i < samples.length && i * stepX <= width + 1; i++) {
      const v = samples[i]!;
      if (Number.isNaN(v)) drawing = false;
      else if (drawing) g.lineTo(i * stepX, y(v));
      else g.moveTo(i * stepX, y(v)), (drawing = true);
    }
    return;
  }
  // More samples than pixels: the highest and the lowest of each pixel, so short spikes are not lost.
  for (let x = 0; x < width; x++) {
    let [low, high] = [Infinity, -Infinity];
    const end = Math.min(samples.length, Math.ceil((x + 1) / stepX));
    for (let i = Math.floor(x / stepX); i < end; i++) {
      const v = samples[i]!;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    if (low > high) {
      drawing = false;
      continue;
    }
    if (drawing) g.lineTo(x, y(low));
    else g.moveTo(x, y(low)), (drawing = true);
    if (high > low) g.lineTo(x, y(high));
  }
}

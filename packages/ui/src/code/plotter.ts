// Draws lines of numbers as curves. The screen stays dark in both themes, like the oscilloscope's.
import type { Colours } from '../circuit/colours.ts';
import { MOST_POINTS, ticks, type Plot } from '../logic/serial.ts';

/** Each curve has its own pattern as well as its own colour. */
export const DASHES: readonly (readonly number[])[] = [[], [7, 4], [2, 4], [9, 4, 2, 4]];

const short = (n: number): string => String(Number(n.toPrecision(4)));

export function drawPlot(g: CanvasRenderingContext2D, width: number, height: number, plot: Plot, c: Colours): void {
  g.fillStyle = c.screen;
  g.fillRect(0, 0, width, height);
  const range = plot.range;
  g.font = '600 12px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = c.screenText;
  if (!range) {
    g.textAlign = 'center';
    g.fillText('Waiting for lines of numbers, such as 512 or 1.5, 2.5', width / 2, height / 2);
    return;
  }
  const [low, high] = range;
  const [left, top, bottom] = [52, 10, height - 10];
  const yOf = (v: number): number => bottom - ((v - low) / (high - low)) * (bottom - top);
  g.strokeStyle = c.screenGrid;
  g.lineWidth = 1;
  g.textAlign = 'right';
  // As many lines as there is room for their numbers.
  for (const v of ticks(low, high, Math.max(1, Math.min(4, Math.floor((bottom - top) / 20))))) {
    const y = Math.round(yOf(v)) + 0.5;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(width, y);
    g.stroke();
    g.fillText(short(v), left - 6, y);
  }
  const inks = [c.channel1, c.channel2, c.channel3, c.channel4];
  const step = (width - left - 4) / (MOST_POINTS - 1);
  for (let s = 0; s < plot.series; s++) {
    g.strokeStyle = inks[s % inks.length]!;
    g.lineWidth = 2;
    g.setLineDash([...DASHES[s % DASHES.length]!]);
    g.beginPath();
    let pen = false;
    plot.points(s).forEach((v, i) => {
      if (Number.isNaN(v)) return void (pen = false);
      const [x, y] = [left + i * step, yOf(v)];
      if (pen) g.lineTo(x, y);
      else g.moveTo(x, y);
      pen = true;
    });
    g.stroke();
  }
  g.setLineDash([]);
}

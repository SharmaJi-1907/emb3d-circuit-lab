// The drawing area: two canvases on top of each other. The lower one holds what stands still and is copied from a
// kept picture that is larger than the window, so panning costs almost nothing. The upper one holds live values,
// the selection and the tools.
import type { Point } from '@anu/contract';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { themeChanged } from '../app/theme.ts';
import { attr, h } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { Signal } from '../core/signal.ts';
import { fitTo, joinBoxes, SQUARE, toPage, toScreen, zoomAt, type Box, type View } from '../logic/view.ts';
import type { Scene } from '../logic/scene.ts';
import { colours } from './colours.ts';
import { LiveArt } from './draw-live.ts';
import { drawOverlay } from './draw-overlay.ts';
import { drawPage, sceneBox } from './draw-page.ts';
import type { Paper, Tools } from './tools.ts';

/** How much further than the window the kept picture reaches, on each side. */
const MARGIN = 0.25;

/** Pixels at the bottom that the colour legend covers while the power is on. */
export const LEGEND = 36;

/** What the kept picture was drawn from. */
interface Kept {
  readonly scene: Scene;
  readonly view: View;
  /** The held buttons and the programs on the boards, which are drawn on it too. */
  readonly state: string;
}

export class CanvasView implements Paper {
  readonly el: HTMLElement;
  /** Takes the focus, the pointer and the keys. */
  readonly surface: HTMLCanvasElement;
  readonly art = new LiveArt();
  showVolts = true;

  private readonly still: HTMLCanvasElement;
  private aside = 0;
  /** The squares got larger or smaller. */
  readonly zoomed = new Signal();
  /** The page moved or changed its size on the screen: what lies over it at a part's place has to follow. */
  readonly moved = new Signal();
  private readonly editor: Editor;
  private readonly live: Live;
  private tools!: Tools;
  private readonly kept = new OffscreenCanvas(1, 1);
  private keptOf: Kept | null = null;
  /** What the lower canvas shows now. */
  private copied: { kept: Kept; view: View } | null = null;
  private view: View = { x: 0, y: 0, scale: SQUARE };
  private width = 0;
  private height = 0;
  private ratio = 1;
  private placed = false;
  /** The view is the one `fit` chose: nobody has zoomed or moved the page by hand since. Then a page that changes its size is fitted again. */
  private fitted = false;

  constructor(editor: Editor, live: Live) {
    this.editor = editor;
    this.live = live;
    this.still = h('canvas', { class: 'page-still', 'aria-hidden': 'true' });
    this.surface = h('canvas', { class: 'page-live', tabindex: 0, role: 'application', 'aria-roledescription': 'circuit drawing', 'aria-describedby': 'page-help' });
    this.el = h('div', { class: 'page' }, this.still, this.surface);
    new ResizeObserver(() => this.resize()).observe(this.el);
    themeChanged.on(() => {
      this.keptOf = null;
      this.redraw();
    });
    live.changed.on(() => {
      if (!live.on) this.art.clear();
      this.redraw();
    });
    // A board got a program, or lost it.
    live.stateChanged.on(this.redraw);
  }

  attach(tools: Tools): void {
    this.tools = tools;
    tools.changed.on(this.redraw);
    this.editor.pickedChanged.on(this.redraw);
    this.editor.changed.on(this.redraw);
  }

  /** 100 is the size the page starts with. */
  get percent(): number {
    return Math.round((this.view.scale / SQUARE) * 100);
  }

  get scale(): number {
    return this.view.scale;
  }

  /** Asks for a new picture. However often it is called, it is drawn once in the next frame. */
  readonly redraw = (): void => soon(this.draw);

  toPage({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const r = this.surface.getBoundingClientRect();
    return toPage(this.view, { x: clientX - r.left, y: clientY - r.top });
  }

  /** Where a point of the page is, in pixels from the corner of the drawing area. */
  toArea(p: Point): Point {
    return toScreen(this.view, p);
  }

  middle(): Point {
    return toPage(this.view, { x: this.width / 2, y: this.height / 2 });
  }

  panBy(dx: number, dy: number): void {
    this.fitted = false;
    this.show({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  /** Zooms round a place on the screen, or round the middle. */
  zoom(factor: number, client?: { clientX: number; clientY: number }): void {
    const r = this.surface.getBoundingClientRect();
    const at = client ? { x: client.clientX - r.left, y: client.clientY - r.top } : { x: this.width / 2, y: this.height / 2 };
    this.fitted = false;
    this.show(zoomAt(this.view, at, factor));
  }

  /** Pixels at the right that something floats over (the card of what is picked): the circuit is shown beside it. */
  leave(aside: number): void {
    if (aside === this.aside) return;
    this.aside = aside;
    if (this.fitted && this.width) this.fit();
  }

  /** Shows the whole circuit. */
  fit(): void {
    const box = sceneBox(this.tools.scene) ?? { left: -10, right: 10, top: -7, bottom: 7 };
    this.show(fitTo(box, this.width - this.aside, this.height - LEGEND));
    this.fitted = true;
  }

  keepInSight(p: Point): void {
    const at = this.toArea(p);
    const edge = 3 * this.scale;
    const push = (v: number, size: number): number => (v < edge ? edge - v : v > size - edge ? size - edge - v : 0);
    const [dx, dy] = [push(at.x, this.width), push(at.y, this.height)];
    if (dx || dy) this.panBy(dx, dy);
  }

  /** Brings things into sight, without moving the page when they already are. */
  reveal(ids: ReadonlySet<string>): void {
    const box = joinBoxes(this.tools.scene.parts.filter((p) => ids.has(p.part.id)).map((p) => p.box));
    if (!box) return;
    // What the colour legend covers at the bottom is not in sight.
    const corner = this.surface.getBoundingClientRect();
    const free = this.toPage({ clientX: corner.left + this.width - this.aside, clientY: corner.top + this.height - LEGEND });
    const seen = { ...this.seen(0), right: free.x, bottom: free.y };
    if (box.left >= seen.left && box.right <= seen.right && box.top >= seen.top && box.bottom <= seen.bottom) return;
    // Too big for the window at this zoom: then the whole circuit is shown.
    if (box.right - box.left > seen.right - seen.left || box.bottom - box.top > seen.bottom - seen.top) return this.fit();
    const middle = this.toArea({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
    this.panBy((this.width - this.aside) / 2 - middle.x, (this.height - LEGEND) / 2 - middle.y);
  }

  private show(view: View): void {
    const zoomed = view.scale !== this.view.scale;
    this.view = view;
    // For tests and for tools that point at the page: where square 0,0 is and how large a square is.
    attr(this.surface, 'data-view', [view.x, view.y, view.scale].map((n) => n.toFixed(2)).join());
    this.redraw();
    this.moved.emit();
    if (zoomed) this.zoomed.emit();
  }

  /** The part of the page in the window, with a margin as a share of the window's size. */
  private seen(margin: number): Box {
    const a = toPage(this.view, { x: -this.width * margin, y: -this.height * margin });
    const b = toPage(this.view, { x: this.width * (1 + margin), y: this.height * (1 + margin) });
    return { left: a.x, top: a.y, right: b.x, bottom: b.y };
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: hgt } = this.el;
    // Hidden behind another screen.
    if (!w || !hgt) return;
    const whole = this.placed && this.wholeInSight();
    const [dx, dy] = [(w - this.width) / 2, (hgt - this.height) / 2];
    [this.width, this.height, this.ratio] = [w, hgt, devicePixelRatio];
    for (const canvas of [this.still, this.surface]) {
      canvas.width = Math.round(w * this.ratio);
      canvas.height = Math.round(hgt * this.ratio);
    }
    this.kept.width = Math.round(w * (1 + 2 * MARGIN) * this.ratio);
    this.kept.height = Math.round(hgt * (1 + 2 * MARGIN) * this.ratio);
    this.keptOf = null;
    if (this.placed && !this.fitted) {
      // The user's own view keeps its middle. Only a circuit that was all there and would now be cut off is fitted again.
      this.show({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
      if (whole && !this.wholeInSight()) this.fit();
    } else {
      this.placed = true;
      this.fit();
    }
  }

  private wholeInSight(): boolean {
    const box = sceneBox(this.tools.scene);
    if (!box || !this.width) return false;
    const seen = this.seen(0);
    return box.left >= seen.left && box.right <= seen.right && box.top >= seen.top && box.bottom <= seen.bottom;
  }

  private readonly draw = (): void => {
    if (!this.width) return;
    const { view, ratio } = this;
    const { scene } = this.tools;
    const kept = this.keepPage(scene);
    if (this.copied?.kept !== kept || this.copied.view !== view) {
      this.copied = { kept, view };
      const g = this.still.getContext('2d', { alpha: false })!;
      g.drawImage(this.kept, Math.round((view.x - kept.view.x - this.width * MARGIN) * ratio), Math.round((view.y - kept.view.y - this.height * MARGIN) * ratio));
    }

    const top = this.surface.getContext('2d')!;
    top.setTransform(1, 0, 0, 1, 0, 0);
    top.clearRect(0, 0, this.surface.width, this.surface.height);
    top.setTransform(view.scale * ratio, 0, 0, view.scale * ratio, view.x * ratio, view.y * ratio);
    const c = colours();
    const moving = this.live.on && this.art.draw(top, scene, this.live, this.seen(0), view.scale, c, this.showVolts);
    drawOverlay(top, this.tools, this.editor.picked, this.editor.marked, this.editor.defOf, view.scale, c);
    if (moving) this.redraw();
  };

  /** Draws the still picture again, but only if the circuit, the zoom or the colours changed, or the page moved too far. */
  private keepPage(scene: Scene): Kept {
    const { view, ratio, width, height } = this;
    const old = this.keptOf;
    const near = old && Math.abs(view.x - old.view.x) <= width * MARGIN && Math.abs(view.y - old.view.y) <= height * MARGIN;
    const { live } = this;
    const state = `${live.pressed}|${live.loaded}`;
    if (old?.scene === scene && old.state === state && old.view.scale === view.scale && near) return old;
    const kept = (this.keptOf = { scene, view, state });
    const g = this.kept.getContext('2d', { alpha: false })!;
    const c = colours();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = c.paper;
    g.fillRect(0, 0, this.kept.width, this.kept.height);
    const k = view.scale * ratio;
    g.setTransform(k, 0, 0, k, (view.x + width * MARGIN) * ratio, (view.y + height * MARGIN) * ratio);
    drawPage(g, scene, this.seen(MARGIN), { scale: view.scale, colours: c, held: (part) => live.isPressed(part), program: (part) => live.programOn(part) });
    return kept;
  }
}

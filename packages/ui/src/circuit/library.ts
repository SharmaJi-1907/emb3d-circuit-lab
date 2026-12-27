// The parts panel on the left: search, a chip for each category, and a tile for each part with its picture.
// Drag a tile onto the page, or click it and then click the page.
import type { PartDef } from '@anu/contract';
import { attr, h } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { calmMotion } from '../app/theme.ts';
import { find } from '../logic/search.ts';
import { partPicture } from '../models/index.ts';
import { symbolPicture } from './symbol.ts';

type Category = PartDef['category'];

/** In the order of the panel. The name is the heading of its tiles and is found by the search. */
const CATEGORIES: readonly (readonly [Category, name: string])[] = [
  ['basic', 'Basic parts'],
  ['power', 'Power'],
  ['switch', 'Switches and buttons'],
  ['output', 'Lights and outputs'],
  ['display', 'Displays'],
  ['sensor', 'Sensors'],
  ['motor', 'Motors and drivers'],
  ['diode', 'Diodes'],
  ['transistor', 'Transistors'],
  ['logic', 'Logic chips'],
  ['chip', 'Other chips'],
  ['board', 'Boards'],
];
const LONG = new Map(CATEGORIES);
/** The chips above the tiles: one short word each. "Chips" is every kind of chip. */
const CHIPS: readonly (readonly [name: string, ...Category[]])[] = [
  ['Basic', 'basic'],
  ['Power', 'power'],
  ['Switches', 'switch'],
  ['Output', 'output'],
  ['Displays', 'display'],
  ['Sensors', 'sensor'],
  ['Motors', 'motor'],
  ['Diodes', 'diode'],
  ['Transistors', 'transistor'],
  ['Chips', 'logic', 'chip'],
  ['Boards', 'board'],
];

export interface LibraryActions {
  /** Picked with a click or a key. */
  choose(def: PartDef): void;
  /** Dragging out of the list began, went on, ended. */
  dragStart(def: PartDef): void;
  drag(e: PointerEvent): void;
  dragEnd(e: PointerEvent | null): void;
}

const DRAG_AFTER = 5;
const COLUMNS = 3;
const RECENT_KEY = 'anu:recent';
const RECENT_MOST = 6;
/** The pointer rests this long on a tile before its card comes. */
const TIP_AFTER = 450;

interface Tile {
  readonly def: PartDef;
  readonly el: HTMLElement;
  readonly button: HTMLButtonElement;
}

export class Library {
  readonly el: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly groups: { category: Category; el: HTMLElement; tiles: Tile[] }[];
  private readonly recent = h('ul', { class: 'parts' });
  private readonly recentBox = h('section', { class: 'recent', 'aria-label': 'Used lately', hidden: true }, h('h3', {}, 'Used lately'), this.recent);
  private readonly none = h('p', { class: 'soft none', hidden: true }, 'No part has that name. Try another word, for example “light” or “ohm”.');
  private readonly chips: { only: readonly Category[] | null; el: HTMLButtonElement }[];
  // Only for the eyes: the same sentence is each tile's description for a screen reader.
  private readonly tip = h('div', { class: 'part-tip', 'aria-hidden': 'true', hidden: true });
  private readonly scroll: HTMLElement;
  private readonly parts: readonly PartDef[];
  private readonly actions: LibraryActions;
  private readonly seen: IntersectionObserver;
  private readonly pictures = new Map<Element, PartDef>();
  /** The categories of the chip that is on, or null for all. */
  private only: readonly Category[] | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(parts: readonly PartDef[], actions: LibraryActions) {
    this.parts = parts;
    this.actions = actions;
    this.search = h('input', {
      type: 'search',
      class: 'field',
      placeholder: 'Search parts, for example 74HC595',
      'aria-label': 'Search parts',
      oninput: () => {
        // A word is looked for in every category.
        this.only = null;
        this.filter();
      },
      onkeydown: (e: KeyboardEvent) => {
        const [first] = this.found();
        if (e.key === 'Enter' && first) this.choose(first);
        if (e.key !== 'ArrowDown') return;
        e.preventDefault();
        this.shownTiles()[0]?.focus();
      },
    });
    this.groups = CATEGORIES.flatMap(([category, long]) => {
      const tiles = parts.filter((p) => p.category === category).map((def) => this.tile(def, 'data-part'));
      if (!tiles.length) return [];
      const el = h('section', { 'aria-label': long }, h('h3', {}, long), h('ul', { class: 'parts' }, ...tiles.map((t) => t.el)));
      return [{ category, el, tiles }];
    });
    const chip = (only: readonly Category[] | null, text: string): { only: readonly Category[] | null; el: HTMLButtonElement } => ({
      only,
      el: h('button', { type: 'button', class: 'chip', onclick: () => this.pick(only) }, text),
    });
    const used = new Set(this.groups.map((g) => g.category));
    this.chips = [chip(null, 'All'), ...CHIPS.filter(([, ...only]) => only.some((c) => used.has(c))).map(([name, ...only]) => chip(only, name))];
    this.scroll = h('div', { class: 'scroll', tabindex: -1 }, this.recentBox, ...this.groups.map((g) => g.el), this.none);
    // A picture is only made for a tile that is in sight: there are more than a hundred parts.
    this.seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const def = this.pictures.get(entry.target);
          if (!entry.isIntersecting || !def) continue;
          this.pictures.delete(entry.target);
          this.seen.unobserve(entry.target);
          void this.picture(entry.target, def);
        }
      },
      { root: this.scroll, rootMargin: '120px' },
    );
    for (const group of this.groups) for (const t of group.tiles) this.watch(t);
    this.el = h(
      'aside',
      { class: 'library', 'aria-label': 'Parts' },
      h('h2', { class: 'unseen' }, 'Parts'),
      h('div', { class: 'search' }, icon('search'), this.search),
      this.chipRow(),
      this.scroll,
      this.tip,
    );
    this.scroll.addEventListener('keydown', (e) => this.walk(e));
    this.scroll.addEventListener('scroll', () => this.hideTip(), { passive: true });
    this.showRecent();
    this.filter();
  }

  focus(): void {
    this.search.focus();
    this.search.select();
  }

  /** The chips in one row, with a step button at an end where more of them wait. */
  private chipRow(): HTMLElement {
    const row = h('div', { class: 'chips', role: 'group', 'aria-label': 'Categories' }, ...this.chips.map((c) => c.el));
    const step = (way: -1 | 1): HTMLButtonElement =>
      // For the mouse only: the keyboard reaches every chip with Tab, which brings it into sight.
      h('button', { type: 'button', class: `chip-step ${way < 0 ? 'back' : 'on'}`, tabindex: -1, 'aria-hidden': 'true', onclick: () => row.scrollBy({ left: way * row.clientWidth * 0.7, behavior: calmMotion.matches ? 'auto' : 'smooth' }) }, icon(way < 0 ? 'left' : 'right'));
    const [back, on] = [step(-1), step(1)];
    const more = (): void => {
      const [start, end] = [row.scrollLeft > 2, row.scrollLeft + row.clientWidth < row.scrollWidth - 2];
      attr(row, 'data-more', [start && 'start', end && 'end'].filter(Boolean).join(' ') || null);
      attr(back, 'hidden', !start);
      attr(on, 'hidden', !end);
    };
    row.addEventListener('scroll', more, { passive: true });
    // A mouse wheel turns up and down; the row goes left and right.
    row.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      row.scrollLeft += e.deltaY;
    });
    new ResizeObserver(more).observe(row);
    return h('div', { class: 'chip-row' }, back, row, on);
  }

  private pick(only: readonly Category[] | null): void {
    this.only = only;
    this.filter();
    this.scroll.scrollTop = 0;
  }

  private choose(def: PartDef): void {
    this.hideTip();
    this.remember(def);
    this.actions.choose(def);
  }

  private found(): PartDef[] {
    // The category's name also finds everything in it.
    const items = this.parts.map((def) => ({ def, name: def.name, words: [...def.words, ...(LONG.get(def.category) ?? '').split(' ')] }));
    return find(items, this.search.value)
      .map((i) => i.def)
      .filter((def) => this.only?.includes(def.category) ?? true);
  }

  private filter(): void {
    const found = new Set(this.found());
    for (const group of this.groups) {
      let any = false;
      for (const { def, el } of group.tiles) {
        attr(el, 'hidden', !found.has(def));
        any ||= found.has(def);
      }
      attr(group.el, 'hidden', !any);
    }
    for (const c of this.chips) attr(c.el, 'aria-pressed', String(c.only === this.only));
    attr(this.none, 'hidden', found.size > 0);
    attr(this.recentBox, 'hidden', this.only !== null || this.search.value.trim() !== '' || !this.recent.childElementCount);
    this.oneStop();
  }

  /** The tiles on the screen now, in reading order. */
  private shownTiles(): HTMLButtonElement[] {
    return [...this.scroll.querySelectorAll<HTMLButtonElement>('section:not([hidden]) li:not([hidden]) > .part')];
  }

  /** The grid takes one Tab stop; the arrow keys go through it. */
  private oneStop(keep?: HTMLButtonElement): void {
    const tiles = this.shownTiles();
    const stop = keep && tiles.includes(keep) ? keep : tiles[0];
    for (const t of this.scroll.querySelectorAll<HTMLButtonElement>('.part')) t.tabIndex = t === stop ? 0 : -1;
  }

  private walk(e: KeyboardEvent): void {
    const from = e.target instanceof HTMLButtonElement ? e.target : null;
    const tiles = this.shownTiles();
    const at = from ? tiles.indexOf(from) : -1;
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + COLUMNS, ArrowUp: at - COLUMNS, Home: 0, End: tiles.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    if (to < 0) return this.focus();
    const next = tiles[Math.min(tiles.length - 1, to)];
    if (!next) return;
    this.oneStop(next);
    next.focus();
  }

  private tile(def: PartDef, mark: 'data-part' | 'data-recent'): Tile {
    const { actions } = this;
    const button = h('button', { type: 'button', class: 'part', [mark]: def.type, 'aria-description': def.about }, h('span', { class: 'part-picture' }, symbolPicture(def)), h('span', { class: 'part-name' }, def.name));
    let from: { x: number; y: number } | null = null;
    let dragging = false;
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      from = { x: e.clientX, y: e.clientY };
      dragging = false;
      this.hideTip();
      button.setPointerCapture(e.pointerId);
    });
    button.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!dragging && Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_AFTER) {
        dragging = true;
        actions.dragStart(def);
      }
      if (dragging) actions.drag(e);
    });
    const end = (e: PointerEvent | null): void => {
      from = null;
      if (!dragging) return;
      if (e) this.remember(def);
      actions.dragEnd(e);
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', () => end(null));
    button.addEventListener('click', () => {
      // The click that follows a drag is not a choice.
      if (dragging) dragging = false;
      else this.choose(def);
    });
    button.addEventListener('pointerenter', () => {
      clearTimeout(this.tipTimer);
      this.tipTimer = setTimeout(() => this.showTip(def, button), TIP_AFTER);
    });
    button.addEventListener('pointerleave', () => this.hideTip());
    button.addEventListener('focus', () => button.matches(':focus-visible') && this.showTip(def, button));
    button.addEventListener('blur', () => this.hideTip());
    return { def, button, el: h('li', {}, button) };
  }

  private watch(t: Tile): void {
    const place = t.button.firstElementChild;
    if (!place || !t.def.body) return;
    this.pictures.set(place, t.def);
    this.seen.observe(place);
  }

  /** The symbol stays until the 3D picture is there, and for good when there is none. */
  private async picture(place: Element, def: PartDef): Promise<void> {
    const url = await partPicture(def).catch(() => null);
    if (url) place.replaceChildren(h('img', { src: url, alt: '', draggable: 'false' }));
  }

  /** One line about the part, beside its tile and never over the tiles. */
  private showTip(def: PartDef, tile: HTMLElement): void {
    clearTimeout(this.tipTimer);
    this.tip.replaceChildren(h('strong', {}, def.name), h('span', {}, def.about), h('span', { class: 'part-tip-how' }, 'Drag it onto the page, or click and then click the page.'));
    attr(this.tip, 'hidden', false);
    const [panel, at] = [this.el.getBoundingClientRect(), tile.getBoundingClientRect()];
    const top = Math.max(8, Math.min(innerHeight - this.tip.offsetHeight - 8, at.top));
    this.tip.style.transform = `translate(${Math.round(panel.right + 8)}px, ${Math.round(top)}px)`;
  }

  private hideTip(): void {
    clearTimeout(this.tipTimer);
    attr(this.tip, 'hidden', true);
  }

  private recentTypes(): string[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter((t): t is string => typeof t === 'string') : [];
    } catch {
      // Storage can be switched off, or hold something old. Then nothing was used lately.
      return [];
    }
  }

  private remember(def: PartDef): void {
    const types = [def.type, ...this.recentTypes().filter((t) => t !== def.type)].slice(0, RECENT_MOST);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(types));
    } catch {
      // As above.
    }
    this.showRecent(types);
    this.filter();
  }

  private showRecent(types = this.recentTypes()): void {
    const defs = types.flatMap((type) => this.parts.find((p) => p.type === type) ?? []);
    const tiles = defs.map((def) => this.tile(def, 'data-recent'));
    for (const old of this.recent.querySelectorAll('.part-picture')) {
      this.seen.unobserve(old);
      this.pictures.delete(old);
    }
    this.recent.replaceChildren(...tiles.map((t) => t.el));
    tiles.forEach((t) => this.watch(t));
  }
}

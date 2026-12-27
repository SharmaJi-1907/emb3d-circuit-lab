// The list of parts on the left. Drag one onto the page, or click it and then click the page.
import type { PartDef } from '@anu/contract';
import { attr, h } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { find } from '../logic/search.ts';
import { symbolPicture } from './symbol.ts';

const CATEGORIES: Readonly<Record<PartDef['category'], string>> = {
  power: 'Power',
  basic: 'Basic parts',
  switch: 'Switches and buttons',
  output: 'Lights and outputs',
  diode: 'Diodes',
  transistor: 'Transistors',
  chip: 'Chips',
  board: 'Boards',
};

export interface LibraryActions {
  /** Picked with a click or a key. */
  choose(def: PartDef): void;
  /** Dragging out of the list began, went on, ended. */
  dragStart(def: PartDef): void;
  drag(e: PointerEvent): void;
  dragEnd(e: PointerEvent | null): void;
}

const DRAG_AFTER = 5;

export class Library {
  readonly el: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly groups: { el: HTMLElement; items: { def: PartDef; el: HTMLElement }[] }[];
  private readonly none: HTMLElement;
  private readonly parts: readonly PartDef[];

  constructor(parts: readonly PartDef[], actions: LibraryActions) {
    this.parts = parts;
    this.search = h('input', {
      type: 'search',
      class: 'field',
      placeholder: 'Search parts',
      'aria-label': 'Search parts',
      oninput: () => this.filter(),
      onkeydown: (e: KeyboardEvent) => {
        const [first] = this.found();
        if (e.key === 'Enter' && first) actions.choose(first);
      },
    });
    this.groups = (Object.keys(CATEGORIES) as PartDef['category'][]).flatMap((category) => {
      const items = parts.filter((p) => p.category === category).map((def) => ({ def, el: item(def, actions) }));
      if (!items.length) return [];
      const el = h('section', { 'aria-label': CATEGORIES[category] }, h('h3', {}, CATEGORIES[category]), h('ul', { class: 'parts' }, ...items.map((i) => i.el)));
      return [{ el, items }];
    });
    this.none = h('p', { class: 'soft', hidden: true }, 'No part has that name. Try another word, for example “light” or “ohm”.');
    this.el = h(
      'aside',
      { class: 'library', 'aria-label': 'Parts' },
      h('div', { class: 'panel-head' }, h('h2', {}, 'Parts')),
      h('div', { class: 'search' }, icon('search'), this.search),
      h('div', { class: 'scroll', tabindex: -1 }, ...this.groups.map((g) => g.el), this.none),
    );
  }

  focus(): void {
    this.search.focus();
    this.search.select();
  }

  private found(): PartDef[] {
    // The category's name also finds everything in it.
    const items = this.parts.map((def) => ({ def, name: def.name, words: [...def.words, ...CATEGORIES[def.category].split(' ')] }));
    return find(items, this.search.value).map((i) => i.def);
  }

  private filter(): void {
    const found = new Set(this.found());
    for (const group of this.groups) {
      let any = false;
      for (const { def, el } of group.items) {
        attr(el, 'hidden', !found.has(def));
        any ||= found.has(def);
      }
      attr(group.el, 'hidden', !any);
    }
    attr(this.none, 'hidden', found.size > 0);
  }
}

function item(def: PartDef, actions: LibraryActions): HTMLElement {
  const button = h('button', { type: 'button', class: 'part', title: def.about, 'data-part': def.type }, symbolPicture(def), h('span', {}, def.name));
  let from: { x: number; y: number } | null = null;
  let dragging = false;
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    from = { x: e.clientX, y: e.clientY };
    dragging = false;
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
    if (dragging) actions.dragEnd(e);
  };
  button.addEventListener('pointerup', end);
  button.addEventListener('pointercancel', () => end(null));
  button.addEventListener('click', () => {
    // The click that follows a drag is not a choice.
    if (dragging) dragging = false;
    else actions.choose(def);
  });
  return h('li', {}, button);
}

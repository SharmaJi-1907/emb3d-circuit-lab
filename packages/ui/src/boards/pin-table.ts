// The table of the pins: found by a word or by what they do, and picked with the mouse or the arrow keys.
import { attr, h, setText, type Child } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import type { Item, ItemPin } from './items.ts';
import { filterCounts, FILTERS, findPins, KIND_NAME, PART_FILTERS, stepPin, type PinFilter } from './pins.ts';

export interface PinTable {
  readonly el: HTMLElement;
  /** Shows the pins of something else, all of them. */
  show(item: Item): void;
  /** The picked pin. `reveal`: bring its row into view. */
  mark(pin: string | null, reveal: boolean): void;
  point(pin: string | null): void;
  /** The pin after or before the picked one, among those listed. */
  step(back: boolean): ItemPin | undefined;
  /** To the search field. */
  focus(): void;
}

/** With fewer pins than this there is nothing to search. */
const FEW = 6;

export function makePinTable(events: { pick(pin: string | null): void; point(pin: string | null): void }): PinTable {
  let item: Item | null = null;
  let picked: string | null = null;
  let filter: PinFilter = 'all';

  const search = h('input', { type: 'search', id: 'board-search', class: 'field', placeholder: 'Search the pins', 'aria-label': 'Search the pins', oninput: () => list() });
  const filters = h('div', { class: 'board-filters', role: 'group', 'aria-label': 'Show these pins' });
  const count = h('p', { class: 'soft board-count', role: 'status' });
  const finder = h('div', { class: 'board-finder' }, h('div', { class: 'search' }, icon('search'), search), filters);
  const head = h('tr', {});
  const rows = h('tbody', {});
  const table = h('table', { class: 'board-table' }, h('caption', { class: 'unseen' }, 'The pins'), h('thead', {}, head), rows);

  const listed = (): readonly ItemPin[] => (item ? findPins(item, search.value, filter) : []);
  const numbered = (): boolean => item?.pins.some((p) => p.number !== undefined) ?? false;
  const showFilters = (): void => {
    if (!item) return;
    const kinds = item.board ? FILTERS : PART_FILTERS;
    const counts = filterCounts(item, kinds);
    filters.replaceChildren(
      ...kinds.map((f) =>
        h(
          'button',
          { type: 'button', class: 'tool board-filter', 'data-filter': f.id, 'aria-pressed': String(f.id === filter), 'aria-disabled': counts[f.id] ? null : 'true', onclick: () => counts[f.id] && setFilter(f.id) },
          f.name,
          h('span', { class: 'board-number' }, String(counts[f.id] ?? 0)),
        ),
      ),
    );
  };
  const setFilter = (next: PinFilter): void => {
    filter = next;
    showFilters();
    list();
  };
  const cells = (pin: ItemPin): Child[] => [
    h('td', {}, h('span', { class: 'board-kind', 'data-kind': pin.kind }, KIND_NAME[pin.kind])),
    item?.board && h('td', { class: 'board-chip' }, pin.chip ?? '—'),
    h(
      'td',
      {},
      pin.functions.slice(0, 3).join(', '),
      pin.functions.length > 3 && h('span', { class: 'soft' }, ` and ${pin.functions.length - 3} more`),
      pin.warning !== undefined && h('span', { class: 'board-flag' }, icon('warn'), h('span', { class: 'unseen' }, `Warning: ${pin.warning}`)),
    ),
  ];
  const list = (): void => {
    if (!item) return;
    const pins = listed();
    const all = item.pins.length;
    setText(count, pins.length === all ? `${all} ${all === 1 ? 'pin' : 'pins'}` : `${pins.length} of ${all} pins`);
    head.replaceChildren(...[...(numbered() ? ['No.'] : []), 'Pin', 'Kind', ...(item.board ? ['Chip', 'Can do'] : ['What it does'])].map((name) => h('th', { scope: 'col' }, name)));
    // One button of the table takes the Tab key: the picked pin's, or the first.
    const stop = pins.some((p) => p.id === picked) ? picked : pins[0]?.id;
    // The whole row takes a click, and hears that of its button too.
    rows.replaceChildren(
      ...pins.map((pin) =>
        h(
          'tr',
          { 'data-pin': pin.id, 'aria-selected': String(pin.id === picked), onpointerenter: () => events.point(pin.id), onpointerleave: () => events.point(null), onclick: () => events.pick(pin.id === picked ? null : pin.id) },
          numbered() && h('td', { class: 'board-number' }, String(pin.number ?? '')),
          h('th', { scope: 'row' }, h('button', { type: 'button', class: 'board-pin', tabindex: pin.id === stop ? 0 : -1, 'aria-pressed': String(pin.id === picked) }, pin.name)),
          ...cells(pin),
        ),
      ),
    );
    if (!pins.length) rows.append(h('tr', {}, h('td', { colspan: head.childElementCount, class: 'soft' }, 'No pin fits. Try another word or filter.')));
  };
  const rowOf = (pin: string): HTMLElement | null => rows.querySelector<HTMLElement>(`[data-pin="${CSS.escape(pin)}"]`);
  table.addEventListener('keydown', (e) => {
    const pins = listed();
    const at = e.target instanceof Element ? (e.target.closest('tr')?.getAttribute('data-pin') ?? null) : null;
    const to = { ArrowDown: stepPin(pins, at, false), ArrowUp: stepPin(pins, at, true), Home: pins[0], End: pins.at(-1) }[e.key];
    if (!to) return;
    e.preventDefault();
    // Going through the table shows each pin at once, so the model can be watched while the keys are pressed.
    events.pick(to.id);
    rowOf(to.id)?.querySelector('button')?.focus();
  });
  const showAll = (): void => {
    search.value = '';
    filter = 'all';
    showFilters();
  };

  return {
    el: h('div', { class: 'board-pins' }, finder, count, h('div', { class: 'scroll' }, table)),
    show(next) {
      item = next;
      picked = null;
      attr(finder, 'hidden', next.pins.length < FEW);
      showAll();
      list();
    },
    mark(pin, reveal) {
      picked = pin;
      // Hidden by the search or the filter: show all pins again, so the table has it.
      if (pin !== null && !listed().some((p) => p.id === pin)) showAll();
      list();
      if (reveal && pin !== null) rowOf(pin)?.scrollIntoView({ block: 'nearest' });
    },
    point(pin) {
      for (const row of rows.children) attr(row, 'data-pointed', pin !== null && row.getAttribute('data-pin') === pin ? 'true' : null);
    },
    step: (back) => stepPin(listed(), picked, back),
    focus: () => search.focus(),
  };
}

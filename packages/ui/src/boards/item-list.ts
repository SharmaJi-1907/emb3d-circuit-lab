// The list of everything in the Library: boards, chips and parts in groups, each with a small picture.
import { symbolPicture } from '../circuit/symbol.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { find } from '../logic/search.ts';
import { partPicture } from '../models/index.ts';
import { GROUP_IDS, groupName, pictureOf, sectionOf, SECTIONS, type Item, type SectionId } from './items.ts';

export interface ItemList {
  readonly el: HTMLElement;
  /** The one that is shown. It is brought into view. */
  mark(id: string): void;
  /** To the search field. */
  focus(): void;
  /** Begins to make the small pictures. Not before the large one is there: where 3D is slow they would hold it up. */
  makePictures(): void;
}

export function makeItemList(items: readonly Item[], choose: (id: string) => void): ItemList {
  let section: SectionId | 'all' = 'all';
  let marked = '';
  const waiting = new Map<Element, Item>();
  // A picture is asked for when its row comes into view: making one takes time.
  const watcher = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      const item = waiting.get(target);
      const def = isIntersecting && item ? pictureOf(item) : null;
      if (!def) continue;
      watcher.unobserve(target);
      waiting.delete(target);
      void partPicture(def).then((url) => url !== null && target.firstElementChild?.replaceChildren(h('img', { src: url, alt: '', draggable: false })));
    }
  });
  const rows = items.map((item) => {
    const picture = h('span', { class: 'item-picture' }, item.board || !item.def ? icon('board') : symbolPicture(item.def));
    const el = h('button', { type: 'button', class: 'item', 'data-item': item.id, title: item.about, tabindex: -1, onclick: () => choose(item.id) }, picture, h('span', { class: 'item-words' }, h('strong', {}, item.name), h('span', { class: 'soft' }, item.about)));
    waiting.set(el, item);
    return { item, el };
  });
  const groups = GROUP_IDS.flatMap((id) => {
    const own = rows.filter((r) => r.item.group === id);
    return own.length ? [{ id, own, el: h('section', { 'aria-label': groupName(id) }, h('h3', {}, groupName(id)), ...own.map((r) => r.el)) }] : [];
  });

  const search = h('input', { type: 'search', id: 'library-search', class: 'field', placeholder: 'Search the Library', 'aria-label': 'Search the Library', oninput: () => filter() });
  const none = h('p', { class: 'soft', hidden: true }, 'Nothing here has that name. Try another word, for example “timer” or “5 V”.');
  const count = h('p', { class: 'unseen', role: 'status' });
  const sections = [{ id: 'all' as const, name: 'All' }, ...SECTIONS.filter((s) => items.some((i) => sectionOf(i.group) === s.id))];
  const buttons = sections.map(({ id, name }) => ({
    id,
    el: h('button', { type: 'button', class: 'tool item-section', 'data-section': id, onclick: () => ((section = id), filter()) }, name),
  }));

  /** One of the list takes the Tab key: the one that is shown, or the first. */
  const stops = (): void => {
    const shown = rows.filter((r) => !r.el.hidden);
    const stop = shown.find((r) => r.item.id === marked) ?? shown[0];
    for (const row of rows) attr(row.el, 'tabindex', row === stop ? 0 : -1);
  };
  const filter = (): void => {
    const found = new Set(find(items.map((item) => ({ item, name: item.name, words: [...item.words, item.id, ...groupName(item.group).split(' ')] })), search.value).map((f) => f.item));
    for (const { id, el } of buttons) attr(el, 'aria-pressed', String(id === section));
    let shown = 0;
    for (const group of groups) {
      let any = false;
      for (const { item, el } of group.own) {
        const fits = found.has(item) && (section === 'all' || sectionOf(item.group) === section);
        attr(el, 'hidden', !fits);
        any ||= fits;
        if (fits) shown++;
      }
      attr(group.el, 'hidden', !any);
    }
    attr(none, 'hidden', shown > 0);
    setText(count, `${shown} found`);
    stops();
  };
  const step = (e: KeyboardEvent): void => {
    const shown = groups.flatMap((g) => g.own).filter((r) => !r.el.hidden && !r.el.closest('[hidden]'));
    const at = shown.findIndex((r) => r.el === e.target);
    if (e.target === search) {
      if (e.key === 'Enter' && shown[0]) choose(shown[0].item.id);
      if (e.key !== 'ArrowDown') return;
    }
    const to = { ArrowDown: shown[at + 1], ArrowUp: shown[at - 1], Home: shown[0], End: shown.at(-1) }[e.key];
    if (!to) return;
    e.preventDefault();
    to.el.focus();
  };
  const el = h(
    'aside',
    { class: 'library-list', 'aria-label': 'Boards, chips and parts', onkeydown: step },
    h('div', { class: 'search' }, icon('search'), search),
    h('div', { class: 'item-sections', role: 'group', 'aria-label': 'Show these' }, ...buttons.map((b) => b.el)),
    count,
    h('div', { class: 'scroll' }, ...groups.map((g) => g.el), none),
  );
  filter();
  return {
    el,
    mark(id) {
      marked = id;
      const now = rows.find((r) => r.item.id === id);
      for (const row of rows) attr(row.el, 'aria-current', row === now ? 'true' : null);
      if (now?.el.hidden) {
        // Chosen from elsewhere while the list was showing something else.
        section = 'all';
        search.value = '';
        filter();
      }
      stops();
      now?.el.scrollIntoView({ block: 'nearest' });
    },
    focus() {
      search.focus();
      search.select();
    },
    makePictures() {
      for (const el of waiting.keys()) watcher.observe(el);
    },
  };
}

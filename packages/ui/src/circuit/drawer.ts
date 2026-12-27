// The drawer under the drawing: the oscilloscope, the serial monitor and the warnings, one at a time, or shut.
import { attr, h, setText } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';

export interface DrawerTab {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly el: HTMLElement;
  /** Called every time it is brought to the front. */
  opened?(): void;
}

const KEY = 'anu:drawer';

export interface Drawer {
  readonly el: HTMLElement;
  /** The tab in front, or null while the drawer is shut. */
  readonly at: string | null;
  open(id: string): void;
  close(): void;
  /** A few words after a tab's name, and how bad they are: "2" on the warnings. */
  note(id: string, text: string, level?: 'danger' | 'warn' | null): void;
}

export function makeDrawer(tabs: readonly DrawerTab[], changed: () => void): Drawer {
  let at: string | null = null;
  let before: string | null = null;
  try {
    before = localStorage.getItem(KEY);
  } catch {
    // Storage can be switched off. Then the drawer starts shut every time.
  }
  const made = tabs.map((tab) => {
    const note = h('span', { class: 'drawer-note' });
    const button = h('button', { type: 'button', class: 'drawer-tab', role: 'tab', id: `drawer-tab-${tab.id}`, 'data-drawer': tab.id, 'aria-controls': `drawer-${tab.id}`, onclick: () => (at === tab.id ? close() : open(tab.id)) }, icon(tab.icon), h('span', {}, tab.name), note);
    const pane = h('div', { class: 'drawer-pane', role: 'tabpanel', id: `drawer-${tab.id}`, 'aria-labelledby': button.id, hidden: true }, tab.el);
    return { tab, button, pane, note };
  });
  const shut = h('button', { type: 'button', class: 'button small bare drawer-close', 'aria-label': 'Close the drawer', title: 'Close the drawer', onclick: () => close() }, icon('down'));
  const list = h('div', { class: 'drawer-list', role: 'tablist', 'aria-label': 'Instruments' }, ...made.map((m) => m.button));
  const el = h('section', { class: 'drawer', 'aria-label': 'Instruments' }, h('div', { class: 'drawer-tabs' }, list, h('span', { class: 'gap' }), shut), ...made.map((m) => m.pane));

  const show = (): void => {
    attr(el, 'data-open', at !== null);
    attr(shut, 'hidden', at === null);
    for (const m of made) {
      const on = m.tab.id === at;
      attr(m.button, 'aria-selected', String(on));
      // One Tab stop for the row; the arrow keys go along it.
      m.button.tabIndex = on || (at === null && m === made[0]) ? 0 : -1;
      attr(m.pane, 'hidden', !on);
    }
    try {
      localStorage.setItem(KEY, at ?? '');
    } catch {
      // As above.
    }
    changed();
  };
  const open = (id: string): void => {
    const found = made.find((m) => m.tab.id === id);
    if (!found) return;
    at = id;
    show();
    found.tab.opened?.();
  };
  const close = (): void => {
    if (at === null) return;
    const focused = el.contains(document.activeElement);
    const from = made.find((m) => m.tab.id === at);
    at = null;
    show();
    if (focused) from?.button.focus();
  };
  list.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const from = made.findIndex((m) => m.button === document.activeElement);
    if (!step || from < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const next = made[(from + step + made.length) % made.length]!;
    for (const m of made) m.button.tabIndex = m === next ? 0 : -1;
    next.button.focus();
  });
  if (before && made.some((m) => m.tab.id === before)) open(before);
  else show();
  return {
    el,
    get at() {
      return at;
    },
    open,
    close,
    note: (id, text, level = null) => {
      const found = made.find((m) => m.tab.id === id);
      if (!found) return;
      setText(found.note, text);
      attr(found.button, 'data-level', level);
    },
  };
}

import { h } from '../core/dom.ts';
import type { Command, Commands } from './commands.ts';
import { show } from './dialogs.ts';

/** Things the hand does that are not commands. */
const BY_HAND = [
  ['Move the page', 'Space and drag, middle button, or two fingers'],
  ['Zoom', 'Mouse wheel, or Ctrl and two fingers'],
  ['Pick several', 'Shift and click, or drag over empty paper'],
  ['Put down several', 'Shift and click while placing a part'],
  ['Move what is picked', 'Arrow keys. With Shift, 5 squares'],
  ['Click with the keyboard', 'Enter'],
  ['Stop or let go', 'Esc'],
];

export function showShortcuts(commands: Commands): void {
  const groups = Map.groupBy(commands.list.filter((c) => c.keys?.length), (c) => c.group);
  const row = (name: string, keys: string): HTMLElement => h('div', {}, h('dt', {}, name), h('dd', {}, keys));
  const section = (title: string, rows: HTMLElement[]): HTMLElement => h('section', {}, h('h3', {}, title), h('dl', { class: 'keys' }, ...rows));
  const order: Command['group'][] = ['File', 'Edit', 'Circuit', 'Power', 'Code', 'View', 'Help'];
  show(
    'Shortcuts',
    h(
      'div',
      { class: 'columns' },
      ...order.flatMap((g) => (groups.has(g) ? [section(g, groups.get(g)!.map((c) => row(c.name, c.keys!.join(' or '))))] : [])),
      section('Mouse and keyboard', BY_HAND.map(([name = '', keys = '']) => row(name, keys))),
    ),
  );
}

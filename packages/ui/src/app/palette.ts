// Ctrl+K: type a few letters, press Enter. It knows every command and every part.
import { attr, h } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { find, type Findable } from '../logic/search.ts';

export interface PaletteItem extends Findable {
  readonly kind: string;
  readonly keys?: string | undefined;
  run(): void;
}

const MOST = 60;

export function openPalette(items: readonly PaletteItem[]): void {
  if (document.querySelector('dialog[open]')) return;
  let found: PaletteItem[] = [];
  let at = 0;
  const list = h('ul', { class: 'palette-list', id: 'palette-list', role: 'listbox', 'aria-label': 'Results' });
  const input = h('input', {
    class: 'field palette-input',
    placeholder: 'Type a command or a part',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': 'palette-list',
    'aria-autocomplete': 'list',
    'aria-label': 'Find a command or a part',
    autofocus: true,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const dialog = h('dialog', { class: 'dialog palette', 'aria-label': 'Find a command or a part' }, h('div', { class: 'search' }, icon('search'), input), list);
  const before = document.activeElement;
  const choose = (item: PaletteItem | undefined): void => {
    if (!item) return;
    dialog.close();
    if (before instanceof HTMLElement || before instanceof SVGElement) before.focus();
    item.run();
  };
  const mark = (): void => {
    [...list.children].forEach((row, i) => attr(row, 'aria-selected', String(i === at)));
    const row = found.length ? list.children[at] : undefined;
    attr(input, 'aria-activedescendant', row?.id);
    row?.scrollIntoView({ block: 'nearest' });
  };
  const fill = (): void => {
    found = find(items, input.value).slice(0, MOST);
    at = 0;
    list.replaceChildren(
      ...found.map((item, i) =>
        h('li', { role: 'option', id: `palette-${i}`, onclick: () => choose(item) }, h('span', { class: 'palette-name' }, item.name), h('span', { class: 'soft' }, item.kind), item.keys && h('kbd', {}, item.keys)),
      ),
    );
    if (!found.length) list.append(h('li', { class: 'soft' }, 'Nothing found. Try another word.'));
    mark();
  };
  input.addEventListener('input', fill);
  dialog.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && found.length) at = (at + step + found.length) % found.length;
    else if (e.key === 'Enter') choose(found[at]);
    else return;
    e.preventDefault();
    mark();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  fill();
}

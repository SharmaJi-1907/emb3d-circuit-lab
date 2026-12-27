// Board packs and libraries: what is installed, what can be had, and how big it is before anything is downloaded.
import type { CodeEvent, CodeTools, Library, Outcome, Pack } from '@anu/contract';
import { ask, openDialog } from '../app/dialogs.ts';
import { attr, h, setText } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import type { Signal } from '../core/signal.ts';
import { sizeText } from '../logic/values.ts';

export interface PacksNeeds {
  readonly code: CodeTools;
  readonly events: Signal<CodeEvent>;
  /** Something was installed or removed. */
  changed(): void;
}

export type PacksTab = 'packs' | 'libraries';

const SEARCH_AFTER = 250;
const textOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something unexpected went wrong.');

/** An installed pack can have hundreds of boards. */
const MOST_BOARDS = 8;
const boardsOf = ({ boards }: Pack): string => boards.slice(0, MOST_BOARDS).map((b) => b.name).join(', ') + (boards.length > MOST_BOARDS ? ` and ${boards.length - MOST_BOARDS} more` : '');

export function showPacks(needs: PacksNeeds, first: PacksTab = 'packs'): void {
  const { code } = needs;
  let tab = first;
  let working = false;
  let asked = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  const list = h('ul', { class: 'pack-list' });
  const about = h('p', { class: 'soft' });
  const search = h('input', { type: 'search', class: 'field', placeholder: 'Search libraries, for example servo', 'aria-label': 'Search libraries' });
  const searchBox = h('div', { class: 'search' }, icon('search'), search);
  const offline = h('p', { class: 'offline', role: 'note' }, icon('warn'), h('span', {}, h('strong', {}, 'This computer is offline. '), 'What is installed keeps working. Getting something new needs the internet.'));
  const failed = h('p', { class: 'error', role: 'alert', hidden: true });
  const bar = h('progress', { class: 'working', max: 1 });
  const told = h('span', {});
  const stop = h('button', { type: 'button', class: 'button small', onclick: () => void code.stop() }, icon('stop'), h('span', {}, 'Stop'));
  const busy = h('div', { class: 'busy', role: 'status', hidden: true }, told, bar, stop);
  const tabs = (['packs', 'libraries'] as const).map((id) =>
    h('button', { type: 'button', class: 'tool', 'data-tab': id, 'aria-pressed': 'false', onclick: () => choose(id) }, icon(id === 'packs' ? 'board' : 'packs'), h('span', {}, id === 'packs' ? 'Board packs' : 'Libraries')),
  );

  const complain = (text: string): void => {
    setText(failed, text);
    attr(failed, 'hidden', !text);
  };
  const showOffline = (): void => attr(offline, 'hidden', navigator.onLine);

  /** Does one download or removal, and shows how it goes. */
  const work = async (text: string, job: () => Promise<Outcome>): Promise<void> => {
    if (working) return;
    working = true;
    complain('');
    setText(told, text);
    bar.removeAttribute('value');
    attr(busy, 'hidden', false);
    dialog.dataset.working = '';
    const outcome = await job().catch((error: unknown): Outcome => ({ ok: false, text: textOf(error) }));
    working = false;
    delete dialog.dataset.working;
    attr(busy, 'hidden', true);
    if (!outcome.ok) complain(outcome.text);
    needs.changed();
    await fill();
  };

  const button = (label: string, look: string, name: string, run: () => void): HTMLElement =>
    h('button', { type: 'button', class: `button small ${look}`.trim(), 'aria-label': `${label} ${name}`, onclick: run }, label);

  const packRow = (p: Pack): HTMLElement => {
    const size = p.download === null ? 'Size not known' : `${sizeText(p.download)} to download`;
    const remove = async (): Promise<void> => {
      const again = p.download === null ? '' : ` (${sizeText(p.download)})`;
      const answer = await ask(`Remove ${p.name}?`, `To build for these boards again, the pack has to be downloaded again${again}.`, [{ id: 'no', label: 'Cancel' }, { id: 'yes', label: 'Remove', look: 'danger' }]);
      if (answer === 'yes') void work(`Removing ${p.name}…`, () => code.removePack(p.id));
    };
    return h(
      'li',
      { class: 'pack', 'data-pack': p.id },
      h('div', { class: 'pack-words' }, h('strong', {}, p.name), h('span', { class: 'soft' }, boardsOf(p)), p.maker !== undefined && h('span', { class: 'soft' }, `Made by ${p.maker}, not by Arduino.`), p.note !== undefined && h('span', { class: 'pack-note' }, p.note)),
      h('div', { class: 'pack-state' }, p.installed === null ? h('span', {}, 'Not installed') : h('span', { class: 'installed' }, icon('check'), `Installed, version ${p.installed}`), h('span', { class: 'soft' }, p.installed === null ? size : `Newest: ${p.newest}`)),
      p.installed === null ? button('Install', 'main', p.name, () => void work(`Getting ${p.name}…`, () => code.installPack(p.id))) : button('Remove', '', p.name, () => void remove()),
    );
  };

  const libraryRow = (l: Library): HTMLElement =>
    h(
      'li',
      { class: 'pack', 'data-library': l.name },
      h('div', { class: 'pack-words' }, h('strong', {}, l.name), h('span', { class: 'soft' }, `By ${l.author}. ${l.about}`)),
      h('div', { class: 'pack-state' }, l.installed === null ? h('span', {}, 'Not installed') : h('span', { class: 'installed' }, icon('check'), `Installed, version ${l.installed}`), h('span', { class: 'soft' }, `Newest: ${l.newest}`)),
      l.installed === null
        ? button('Install', 'main', l.name, () => void work(`Getting ${l.name}…`, () => code.installLibrary(l.name)))
        : button('Remove', '', l.name, () => void work(`Removing ${l.name}…`, () => code.removeLibrary(l.name))),
    );

  /** Asks the tools what there is. A late answer to an older question is thrown away. */
  const fill = async (): Promise<void> => {
    const mine = ++asked;
    showOffline();
    for (const t of tabs) attr(t, 'aria-pressed', String(t.dataset.tab === tab));
    attr(searchBox, 'hidden', tab !== 'libraries');
    try {
      if (tab === 'packs') {
        const packs = await code.packs();
        if (mine !== asked) return;
        setText(about, 'A board pack holds the tools to build code for one family of boards. The size is shown before anything is downloaded.');
        list.replaceChildren(...packs.map(packRow));
      } else {
        const query = search.value.trim();
        const found = await code.libraries(query);
        if (mine !== asked) return;
        setText(about, query ? (found.length ? `${found.length} found.` : 'No library has that name. Try another word.') : found.length ? 'Installed libraries. Search to find more.' : 'No library is installed yet. Search for one, for example “servo”.');
        list.replaceChildren(...found.map(libraryRow));
      }
    } catch (error) {
      if (mine !== asked) return;
      list.replaceChildren();
      complain(textOf(error));
    }
  };
  const choose = (next: PacksTab): void => {
    tab = next;
    complain('');
    void fill();
  };

  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void fill(), SEARCH_AFTER);
  });
  const dialog = openDialog(
    'Board packs and libraries',
    [h('div', { class: 'tools', role: 'group', 'aria-label': 'What to show' }, ...tabs), offline, searchBox, about, list, busy, failed],
    [h('button', { type: 'button', class: 'button main', autofocus: true, onclick: () => void leave() }, 'Close')],
    true,
  );
  dialog.classList.add('packs');
  /** A download never goes on where nobody sees it or can stop it. */
  const leave = async (): Promise<void> => {
    if (working) {
      const answer = await ask('Stop the download?', 'It is still running. What has arrived so far is kept for the next try.', [
        { id: 'stop', label: 'Stop it and close', look: 'danger' },
        { id: 'stay', label: 'Go on', look: 'main' },
      ]);
      if (answer !== 'stop' && working) return;
    }
    dialog.close();
  };
  dialog.addEventListener('cancel', (e) => {
    if (!working) return;
    e.preventDefault();
    void leave();
  });
  const quiet = needs.events.on((event) => {
    if (event.type !== 'progress' || !working) return;
    setText(told, event.share === null ? event.text : `${event.text} ${Math.round(event.share * 100)}%`);
    if (event.share === null) bar.removeAttribute('value');
    else bar.value = event.share;
  });
  addEventListener('online', showOffline);
  addEventListener('offline', showOffline);
  dialog.addEventListener('close', () => {
    // Also when the browser closes it by itself, as it does for a second Esc.
    if (working) void code.stop();
    quiet();
    clearTimeout(searchTimer);
    removeEventListener('online', showOffline);
    removeEventListener('offline', showOffline);
  });
  void fill();
}

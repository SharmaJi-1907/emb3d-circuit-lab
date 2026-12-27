// The data sheet beside the picture: what the thing is, its pins, its values, its symbol, and where all that comes from.
// It is made from our own data. No document of a maker is copied: the sources are named, and that is where to read on.
import { notesOf } from '@anu/boards';
import type { BoardId, Fact, LogicTable, Part, PartDef, Source, Trust } from '@anu/contract';
import { LANGUAGES, whyNot } from '@anu/document';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { symbolPicture } from '../circuit/symbol.ts';
import { boardChoices, runsInside } from '../code/boards.ts';
import { attr, h, type Child } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { keyFacts, type Item, type ItemPin } from './items.ts';
import { makeNow, type NowParts } from './now.ts';
import type { PinTable } from './pin-table.ts';
import { KIND_NAME, limitsOf } from './pins.ts';

export interface Sheet {
  readonly el: HTMLElement;
  /** Shows something else, or the same again when its circuit changed. */
  show(item: Item, pin: ItemPin | undefined): void;
  /** Brings the table of pins to the front. */
  openPins(): void;
  /** The live numbers, as they are now. */
  refresh(): void;
}
export interface SheetParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly table: PinTable;
  /** Made once and moved to where they are needed: a button made again and again would never be let go. */
  readonly buttons: { readonly add: HTMLElement; readonly about: NowParts['buttons']; readonly pin: NowParts['buttons'] };
  inCircuit(): Part | undefined;
  /** Lets the picked pin go. */
  unpick(): void;
}

/** Details that the model draws for the look. They are not in the data. */
const DRAWN = 'Small details are drawn for the look and are not measured: the legs of the chips, the insides of the sockets, and how long the bare pins are.';
const TRUST: Readonly<Record<Trust, string>> = {
  'model-only': 'Its simulation follows a textbook model. It was not checked against a data sheet.',
  checked: 'Its simulation was checked against the values of its data sheet.',
  'compared-with-real-part': 'Its simulation was compared with the real part.',
};
const TABS = ['About', 'Pins', 'Values', 'Symbol', 'Sources'] as const;
type Tab = (typeof TABS)[number];

const section = (title: string, ...children: Child[]): HTMLElement => h('section', {}, h('h3', {}, title), ...children);
const bullets = (items: readonly string[], warn = false): HTMLElement => h('ul', { class: warn ? 'board-list board-warnings' : 'board-list' }, ...items.map((text) => h('li', {}, warn && icon('warn'), h('span', {}, text))));
const factList = (facts: readonly Fact[]): HTMLElement =>
  h('dl', { class: 'board-facts' }, ...facts.map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value, ' ', h('span', { class: 'board-ref' }, h('span', { class: 'unseen' }, 'source '), `[${f.source + 1}]`)))));
const sourceList = (sources: readonly Source[]): HTMLElement =>
  h('ol', { class: 'board-sources' }, ...sources.map((s) => h('li', {}, h('span', { class: 'soft' }, `${s.for[0]?.toUpperCase()}${s.for.slice(1)}: `), s.title, s.url !== undefined && h('span', { class: 'board-url' }, s.url))));

const oneOf = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : (names[0] ?? ''));

/** The packs Anu offers, as in packages/build/src/catalogue.ts: a test holds the two together. */
const PACKS = ['arduino:avr', 'arduino:mbed_rp2040', 'esp32:esp32', 'esp8266:esp8266', 'STMicroelectronics:stm32'];
export const hasPack = (build: BoardId): boolean => PACKS.some((pack) => build.startsWith(`${pack}:`));

/** What a board can do inside Anu, in a word or two and in a sentence. */
export function useOf({ board, def }: Item): { readonly name: string; readonly words: string } | undefined {
  if (!board) return undefined;
  if (board.virtual === 'program') return { name: 'Runs programs', words: '' };
  return def
    ? { name: 'Wiring only', words: 'Wiring only: it feeds your circuit, but no program runs on this board in Anu yet.' }
    : { name: 'Information only', words: 'Information only: it cannot be put into a circuit, and no program runs on it in Anu yet.' };
}

/** The languages the Code screen offers for a board, and whether their programs run inside Anu. */
export function languagesOf({ board, def }: Item): { readonly all: string; readonly inside: string; readonly real: boolean } | undefined {
  if (!board) return undefined;
  // The Code screen has its own name for the boards it can put into a circuit.
  const build = (def && boardChoices([def], [])[0]?.id) ?? board.build;
  const packed = hasPack(build);
  // MicroPython is not built, so it needs no pack.
  const takes = LANGUAGES.filter(({ id }) => whyNot(id, build) === undefined && (packed || id === 'python'));
  const inside = board.virtual === 'program' ? takes.filter(({ id }) => runsInside(def?.type, id)) : [];
  return {
    all: `${takes.length ? `It can be programmed in ${oneOf(takes.map((l) => l.name))}.` : ''}${packed ? '' : ' Anu has no pack for this board yet, so it cannot build Arduino or C++ programs for a real one.'}`.trim(),
    real: takes.length > 0,
    inside: inside.length === 0 ? '' : inside.length === takes.length ? 'Programs run on this board inside Anu.' : `Programs in ${oneOf(inside.map((l) => l.name))} run on this board inside Anu. The other languages need a real board.`,
  };
}

/** What each sign in a logic table means. */
export const LEVEL: Readonly<Record<string, string>> = { L: 'low', H: 'high', X: 'any', '↑': 'rising edge', '↓': 'falling edge', Z: 'off', Q0: 'as before', '/Q0': 'the opposite of before' };

function logicTable({ inputs, outputs, rows, source }: LogicTable): HTMLElement {
  const used = [...new Set(rows.flat())].filter((cell) => cell in LEVEL);
  return section(
    'Logic table',
    h(
      'table',
      { class: 'logic-table' },
      h('caption', { class: 'unseen' }, 'What the outputs are for each state of the inputs'),
      h('thead', {}, h('tr', {}, ...inputs.map((name) => h('th', { scope: 'col' }, name)), ...outputs.map((name) => h('th', { scope: 'col', class: 'logic-out' }, name)))),
      h('tbody', {}, ...rows.map((cells) => h('tr', {}, ...cells.map((cell, i) => h('td', { class: i < inputs.length ? null : 'logic-out', 'data-level': cell }, cell))))),
    ),
    h('p', { class: 'soft' }, `${used.map((cell) => `${cell}: ${LEVEL[cell]}`).join(' · ')}. Source [${source + 1}].`),
  );
}

export function makeSheet({ editor, live, table, buttons, inCircuit, unpick }: SheetParts): Sheet {
  let tab: Tab = 'About';
  let shownFor = '';
  // The live numbers of the whole thing, and those of the picked pin.
  let refreshAbout = (): void => {};
  let refreshPin = (): void => {};
  const refresh = (): void => {
    refreshAbout();
    refreshPin();
  };

  const head = h('header', { class: 'board-head' });
  const card = h('div', { class: 'board-pin-card scroll', role: 'group', 'aria-label': 'The picked pin' });
  const panels: Readonly<Record<Tab, HTMLElement>> = {
    About: h('div', { class: 'scroll' }),
    Pins: h('div', { class: 'board-pins-panel' }, table.el, card),
    Values: h('div', { class: 'scroll' }),
    Symbol: h('div', { class: 'scroll' }),
    Sources: h('div', { class: 'scroll' }),
  };
  for (const name of TABS) {
    attr(panels[name], 'role', 'tabpanel');
    attr(panels[name], 'id', `sheet-${name}`);
    attr(panels[name], 'aria-labelledby', `sheet-tab-${name}`);
  }
  const makeTab = (name: Tab): HTMLButtonElement => h('button', { type: 'button', role: 'tab', id: `sheet-tab-${name}`, class: 'sheet-tab', 'aria-controls': `sheet-${name}`, onclick: () => open(name) }, name);
  const tabs: Readonly<Record<Tab, HTMLButtonElement>> = { About: makeTab('About'), Pins: makeTab('Pins'), Values: makeTab('Values'), Symbol: makeTab('Symbol'), Sources: makeTab('Sources') };
  const bar = h('div', { class: 'sheet-tabs', role: 'tablist', 'aria-label': 'Data sheet', onkeydown: (e: KeyboardEvent) => step(e) }, ...Object.values(tabs));

  const open = (next: Tab): void => {
    tab = tabs[next].hidden ? 'About' : next;
    for (const name of TABS) {
      attr(tabs[name], 'aria-selected', String(name === tab));
      attr(tabs[name], 'tabindex', name === tab ? 0 : -1);
      attr(panels[name], 'hidden', name !== tab);
    }
  };
  const step = (e: KeyboardEvent): void => {
    const shown = TABS.filter((name) => !tabs[name].hidden);
    const at = shown.indexOf(tab);
    const to = { ArrowRight: shown[(at + 1) % shown.length], ArrowLeft: shown.at(at - 1), Home: shown[0], End: shown.at(-1) }[e.key];
    if (!to) return;
    e.preventDefault();
    open(to);
    tabs[to].focus();
  };

  const showHead = (item: Item): void => {
    const runs = item.board?.virtual === 'program';
    head.replaceChildren(
      h('h2', {}, item.name),
      ...(item.board ? [h('span', { class: 'board-badge', 'data-virtual': item.board.virtual }, icon(runs ? 'check' : 'info'), h('span', {}, useOf(item)!.name))] : []),
      h('p', { class: 'soft' }, item.about),
      ...(item.def ? [buttons.add] : []),
    );
  };
  const inGroup = (item: Item, group: Fact['group']): Fact[] => item.facts.filter((f) => f.group === group);

  const showAbout = (item: Item): void => {
    const { board } = item;
    const languages = languagesOf(item);
    const [plain, key] = [inGroup(item, undefined), keyFacts(item.facts)];
    const now = makeNow(item, undefined, { editor, live, buttons: buttons.about, inCircuit });
    refreshAbout = now?.refresh ?? (() => {});
    panels.About.replaceChildren(
      ...(key.length ? [h('dl', { class: 'key-facts', 'aria-label': 'The most important values' }, ...key.map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value))))] : []),
      ...(board && board.virtual === 'information' ? [h('p', { class: 'board-state' }, icon('info'), h('span', {}, useOf(item)!.words, languages?.real ? ' A real one can be programmed from the Code screen.' : ''))] : []),
      ...(languages?.inside ? [h('p', { class: 'board-state', 'data-virtual': 'program' }, icon('check'), h('span', {}, languages.inside))] : []),
      ...(languages ? [h('p', { class: 'board-languages' }, languages.all)] : []),
      ...(now ? [now.el] : []),
      ...(board?.warnings.length ? [section('Take care', bullets(board.warnings, true))] : []),
      ...(plain.length ? [section('Facts', factList(plain))] : []),
      ...(board ? [section('Estimated, not measured', bullets([...notesOf(board.id).estimated, DRAWN]))] : []),
    );
  };

  const showValues = (item: Item): void => {
    const [limits, electrical, timing, box] = [inGroup(item, 'limits'), inGroup(item, 'electrical'), inGroup(item, 'timing'), inGroup(item, 'package')];
    const { logic, body } = item.def ?? {};
    const parts = [
      ...(limits.length ? [h('section', { class: 'sheet-limits' }, h('h3', {}, icon('danger'), 'Never pass these'), factList(limits))] : []),
      ...(electrical.length ? [section('Electrical', factList(electrical))] : []),
      ...(logic ? [logicTable(logic)] : []),
      ...(timing.length ? [section('Timing', factList(timing))] : []),
      ...(box.length ? [section('Package', factList(box))] : []),
      ...(!item.board && body && !box.length ? [section('Package', h('p', {}, `About ${body.size.join(' × ')} mm, as its 3D model is drawn.`))] : []),
    ];
    attr(tabs.Values, 'hidden', parts.length === 0);
    panels.Values.replaceChildren(...parts);
  };
  const showSymbol = (def: PartDef | undefined): void => {
    attr(tabs.Symbol, 'hidden', def === undefined);
    if (!def) return;
    panels.Symbol.replaceChildren(
      h('div', { class: 'sheet-symbol' }, symbolPicture(def)),
      h('p', {}, `This is how it is drawn in a circuit. Its name there starts with ${def.prefix}: ${def.prefix}1, ${def.prefix}2.`),
    );
  };
  const showSources = (item: Item): void =>
    panels.Sources.replaceChildren(
      section('Where the values come from', sourceList(item.sources)),
      ...(item.page === undefined ? [] : [section('The maker’s page', h('span', { class: 'board-url' }, item.page))]),
      ...(item.def && !item.board ? [section('How far it was checked', h('p', {}, TRUST[item.def.trust]))] : []),
    );

  const showPin = (item: Item, pin: ItemPin | undefined): void => {
    refreshPin = () => {};
    attr(card, 'hidden', pin === undefined);
    if (!pin) return;
    const now = makeNow(item, pin, { editor, live, buttons: buttons.pin, inCircuit });
    refreshPin = now?.refresh ?? refreshPin;
    const notes = item.board ? notesOf(item.board.id) : { estimated: [] };
    const limits = item.board && limitsOf(pin, notes.usualAmps !== undefined);
    const usual = notes.usualAmps !== undefined && (pin.amps ?? 0) > 0;
    card.replaceChildren(
      h(
        'div',
        { class: 'board-pin-head' },
        h('h3', {}, pin.name),
        pin.number !== undefined && h('span', { class: 'soft' }, `Pin ${pin.number}`),
        h('span', { class: 'board-kind', 'data-kind': pin.kind }, KIND_NAME[pin.kind]),
        h('span', { class: 'gap' }),
        h('button', { type: 'button', class: 'button bare small', 'aria-label': 'Let this pin go', onclick: unpick }, icon('close')),
      ),
      ...(pin.chip === undefined ? [] : [h('p', { class: 'soft' }, `On the chip it is ${pin.chip}.`)]),
      ...(pin.warning === undefined ? [] : [h('p', { class: 'board-warning' }, icon('warn'), h('span', {}, h('strong', {}, 'Warning: '), pin.warning))]),
      ...(now ? [now.el] : []),
      ...(pin.functions.length ? [item.board ? section('Can do', bullets(pin.functions)) : h('p', {}, pin.functions.join(', '))] : []),
      ...(limits
        ? [
            section(
              'Limits',
              h('dl', { class: 'board-facts' }, h('div', {}, h('dt', {}, 'Voltage'), h('dd', {}, limits.volts)), h('div', {}, h('dt', {}, 'Current'), h('dd', {}, limits.amps))),
              usual && h('p', { class: 'soft' }, notes.usualAmps),
            ),
          ]
        : []),
    );
    card.scrollTop = 0;
  };

  open(tab);
  return {
    el: h('aside', { class: 'board-info', 'aria-label': 'Data sheet' }, head, bar, h('div', { class: 'sheet-body' }, ...Object.values(panels))),
    show(item, pin) {
      const part = inCircuit()?.id ?? '';
      const [whole, key] = [`${item.id} ${part}`, `${item.id} ${part} ${pin?.id ?? ''}`];
      if (key !== shownFor) {
        if (!shownFor.startsWith(`${whole} `)) {
          const same = shownFor.startsWith(`${item.id} `);
          showHead(item);
          showAbout(item);
          showValues(item);
          showSymbol(item.def);
          showSources(item);
          // Something else starts at its beginning. The same thing stays where the reader is.
          if (!same) for (const name of TABS) panels[name].scrollTop = 0;
          open(tab);
        }
        showPin(item, pin);
        shownFor = key;
      }
      refresh();
    },
    openPins: () => open('Pins'),
    refresh,
  };
}

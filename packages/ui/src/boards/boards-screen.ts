// The 3D Boards screen: a board to turn and look at, the table of its pins, and everything known about the picked pin.
// The table, the panel and the model always show the same pin. When the open circuit has this board, the pin's live
// voltage and current and the lights on the board come from the same frames as the Circuit screen.
import { BOARDS, notesOf } from '@anu/boards';
import type { BoardDef, BoardPin, Part, PartDef, Source } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import type { Screen } from '../app/screens.ts';
import { themeChanged } from '../app/theme.ts';
import { attr, h, setText, type Child } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { joinedTo, listWords } from '../logic/describe.ts';
import { sceneOf, symbolBox } from '../logic/scene.ts';
import { reading } from '../logic/values.ts';
import { joinBoxes } from '../logic/view.ts';
import { makeFlat } from './flat.ts';
import type { BoardLight } from './model.ts';
import type { ViewName } from './orbit.ts';
import { filterCounts, FILTERS, findPins, KIND_NAME, limitsOf, partFor, pinLine, stepPin, type PinFilter } from './pins.ts';
import type { Target } from './shape.ts';
import type { View3d } from './view3d.ts';

export interface BoardsParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly commands: Commands;
  readonly parts: readonly PartDef[];
  /** Speaks to people who use a screen reader. */
  say(text: string): void;
  /** A short message that everybody sees. */
  flash(text: string): void;
  showCircuit(): void;
  /** Marks a pin of a part on the Circuit screen, so that it is found there. Null takes the mark off. */
  markPin(pin: { readonly part: string; readonly pin: string } | null): void;
}

export interface BoardsScreen extends Screen {
  /** Shows a board, and picks one of its pins when asked. */
  show(board: string, pin?: string): void;
}

/** What the screen needs from a picture of the board, 3D or flat. */
type Picture = Pick<View3d, 'show' | 'mark' | 'point' | 'lights'> & Partial<Pick<View3d, 'view' | 'zoom' | 'themed'>>;

/** Live numbers change this often. Faster cannot be read. */
const EVERY = 120;
/** A light counts as on above this brightness. */
const LIT = 0.3;
/** Details that the model draws for the look. They are not in the board's data. */
const DRAWN = 'Small details are drawn for the look and are not measured: the legs of the chips, the insides of the sockets, and how long the bare pins are.';

/** Whether this computer can draw 3D: why not, or whether it does so without a graphics card. */
function ask3d(): { readonly why: string } | { readonly soft: boolean } {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return { why: 'This computer cannot draw 3D: its graphics are switched off or too old.' };
    const names = context.getExtension('WEBGL_debug_renderer_info');
    const name = names ? String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '';
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return { soft: /swiftshader|llvmpipe|software/i.test(name) };
  } catch {
    return { why: 'This computer cannot draw 3D.' };
  }
}

export function boardsScreen({ editor, live, commands, parts, say, flash, showCircuit, markPin }: BoardsParts): BoardsScreen {
  const inCircuit = (board: BoardDef): Part | undefined => {
    const def = partFor(board, parts);
    if (!def) return undefined;
    const picked = editor.onlyPart === undefined ? undefined : editor.circuit.parts.get(editor.onlyPart);
    return picked?.type === def.type ? picked : [...editor.circuit.parts.values()].find((p) => p.type === def.type);
  };
  /** The first board of the circuit, so the screen opens on what the user is working with. */
  const ofCircuit = (): BoardDef | undefined => BOARDS.find((b) => inCircuit(b) !== undefined);

  let board: BoardDef = ofCircuit() ?? BOARDS[0]!;
  let picked: string | null = null;
  let pointed: string | null = null;
  let filter: PinFilter = 'all';
  let picture: Picture | null = null;
  let view3d: View3d | null = null;
  let refreshLive: () => void = () => {};

  const pinOf = (id: string | null): BoardPin | undefined => board.pins.find((p) => p.id === id);
  const listed = (): BoardPin[] => findPins(board, search.value, filter);

  // The picture

  const canvas = h('canvas', { class: 'board-canvas', tabindex: 0, role: 'application', 'aria-describedby': 'board-keys' });
  const loading = h('p', { class: 'soft board-loading', role: 'status' }, 'Loading the 3D view…');
  const why = h('p', { class: 'board-why', role: 'note', hidden: true });
  const tip = h('div', { class: 'board-tip', hidden: true });
  const keys = h('p', { id: 'board-keys', class: 'soft board-keys' }, 'Drag to turn. Wheel or pinch to zoom. Shift and drag to move. Arrow keys turn too, and N picks the next pin.');
  const note = h('p', { class: 'board-note', role: 'note' }, icon('info'), h('span', {}, 'Information only: programs do not run on this board in Anu yet.'));
  const stage = h('div', { class: 'board-stage' }, canvas, loading, why, note, keys, tip);

  const over = (target: Target | null, x: number, y: number): void => {
    const pin = target?.pin === undefined ? undefined : pinOf(target.pin);
    const name = pin ? `${pin.name}: ${KIND_NAME[pin.kind].toLowerCase()}. ${pin.functions[0]}` : target?.solid === undefined ? '' : (board.solids[target.solid]?.name ?? '');
    point(pin?.id ?? null);
    attr(stage, 'data-over', pin ? 'pin' : null);
    attr(tip, 'hidden', name === '');
    if (name === '') return;
    setText(tip, name);
    const box = stage.getBoundingClientRect();
    const [left, top] = [Math.min(box.width - tip.offsetWidth - 8, Math.max(8, x - box.left + 14)), y - box.top > 60 ? y - box.top - tip.offsetHeight - 12 : y - box.top + 22];
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };
  const events = { over, pick: (pin: string) => pick(pin === picked ? null : pin, true) };

  const showBoard = (): void => {
    picture?.show(board, notesOf(board.id).colour ?? 'green');
    picture?.mark(picked);
    attr(canvas, 'aria-label', `3D model of the ${board.name}`);
    light();
  };
  const useFlat = (reason: string): void => {
    const flat = makeFlat(events);
    canvas.replaceWith(flat.el);
    picture = flat;
    setText(why, `${reason} The board is shown flat from above instead. The pins, the table and the details work the same.`);
    attr(why, 'hidden', false);
    attr(keys, 'hidden', true);
    attr(stage, 'data-view', 'flat');
  };
  const start = async (): Promise<void> => {
    const can = ask3d();
    if ('why' in can) useFlat(can.why);
    else {
      try {
        const { makeView3d } = await import('./view3d.ts');
        picture = view3d = makeView3d(canvas, events, can.soft);
        attr(stage, 'data-view', '3d');
      } catch {
        useFlat('The 3D view could not be started on this computer.');
      }
    }
    loading.remove();
    showBoard();
    commands.refreshed.emit();
  };

  // The lights on the board

  const levelOf = (light: BoardLight): number => {
    const part = inCircuit(board);
    if (!part || !live.on || live.frame === null) return 0;
    // Volts of a pin above the board's own ground: a circuit without a Ground part has its zero anywhere.
    const ground = board.pins.find((p) => p.kind === 'ground');
    const volts = (pin: string): number => live.volts({ part: part.id, pin }) - (ground ? live.volts({ part: part.id, pin: ground.id }) : 0);
    // The power light follows the board's own supply. A board whose part has no such pin is lit while the power is on.
    if (light.from === 'power') return volts('5v') < 2.5 ? 0 : 1;
    // The simulator gives one brightness for a board: that of the light its program blinks.
    const first = board.solids.find((s) => s.light && s.light.from !== 'power')?.light?.from;
    if (light.from === first) return live.glow(part.id);
    return volts(light.from) > (pinOf(light.from)?.volts ?? 5) / 2 ? 1 : 0;
  };
  const light = (): void => picture?.lights(levelOf);

  // The table

  const search = h('input', { type: 'search', id: 'board-search', class: 'field', placeholder: 'Search the pins', 'aria-label': 'Search the pins', oninput: () => list() });
  const filters = h('div', { class: 'board-filters', role: 'group', 'aria-label': 'Show these pins' });
  const count = h('p', { class: 'soft board-count', role: 'status' });
  const rows = h('tbody', {});
  const table = h(
    'table',
    { class: 'board-table' },
    h('caption', { class: 'unseen' }, 'The pins of the board'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Pin'), h('th', { scope: 'col' }, 'Kind'), h('th', { scope: 'col' }, 'Chip'), h('th', { scope: 'col' }, 'Can do'))),
    rows,
  );
  const showFilters = (): void => {
    const counts = filterCounts(board);
    filters.replaceChildren(
      ...FILTERS.map((f) =>
        h(
          'button',
          { type: 'button', class: 'tool board-filter', 'data-filter': f.id, 'aria-pressed': String(f.id === filter), 'aria-disabled': counts[f.id] ? null : 'true', onclick: () => counts[f.id] && setFilter(f.id) },
          f.name,
          h('span', { class: 'board-number' }, String(counts[f.id])),
        ),
      ),
    );
  };
  const setFilter = (next: PinFilter): void => {
    filter = next;
    showFilters();
    list();
  };
  const list = (): void => {
    const pins = listed();
    setText(count, pins.length === board.pins.length ? `${pins.length} pins` : `${pins.length} of ${board.pins.length} pins`);
    // The whole row takes a click, and hears that of its button too.
    // One button of the table takes the Tab key: the picked pin's, or the first.
    const stop = pins.some((p) => p.id === picked) ? picked : pins[0]?.id;
    rows.replaceChildren(
      ...pins.map((pin) =>
        h(
          'tr',
          { 'data-pin': pin.id, 'aria-selected': String(pin.id === picked), onpointerenter: () => point(pin.id), onpointerleave: () => point(null), onclick: () => pick(pin.id === picked ? null : pin.id) },
          h(
            'th',
            { scope: 'row' },
            h('button', { type: 'button', class: 'board-pin', tabindex: pin.id === stop ? 0 : -1, 'aria-pressed': String(pin.id === picked) }, pin.name),
          ),
          h('td', {}, h('span', { class: 'board-kind', 'data-kind': pin.kind }, KIND_NAME[pin.kind])),
          h('td', { class: 'board-chip' }, pin.chip ?? '—'),
          h('td', {}, pin.functions.slice(0, 3).join(', '), pin.functions.length > 3 && h('span', { class: 'soft' }, ` and ${pin.functions.length - 3} more`), pin.warning !== undefined && h('span', { class: 'board-flag' }, icon('warn'), h('span', { class: 'unseen' }, `Warning: ${pin.warning}`))),
        ),
      ),
    );
    if (!pins.length) rows.append(h('tr', {}, h('td', { colspan: 4, class: 'soft' }, 'No pin fits. Try another word or filter.')));
  };
  const focusPin = (id: string): void => rows.querySelector<HTMLElement>(`[data-pin="${id}"] button`)?.focus();
  table.addEventListener('keydown', (e) => {
    const pins = listed();
    const at = e.target instanceof Element ? (e.target.closest('tr')?.getAttribute('data-pin') ?? null) : null;
    const to = { ArrowDown: stepPin(pins, at, false), ArrowUp: stepPin(pins, at, true), Home: pins[0], End: pins.at(-1) }[e.key];
    if (!to) return;
    e.preventDefault();
    // Going through the table shows each pin at once, so the model can be watched while the keys are pressed.
    pick(to.id);
    focusPin(to.id);
  });

  // The details

  const body = h('div', { class: 'scroll' });
  const info = h('aside', { class: 'board-info', 'aria-label': 'Details' }, body);

  const sourceList = (sources: readonly Source[]): HTMLElement =>
    h('ol', { class: 'board-sources' }, ...sources.map((s) => h('li', {}, h('span', { class: 'soft' }, `${s.for[0]?.toUpperCase()}${s.for.slice(1)}: `), s.title, s.url !== undefined && h('span', { class: 'board-url' }, s.url))));
  const bullets = (items: readonly string[], warn = false): HTMLElement => h('ul', { class: warn ? 'board-list board-warnings' : 'board-list' }, ...items.map((text) => h('li', {}, warn && icon('warn'), h('span', {}, text))));
  const section = (title: string, ...children: Child[]): HTMLElement => h('section', {}, h('h3', {}, title), ...children);
  const state = (): HTMLElement =>
    board.virtual === 'program'
      ? h('p', { class: 'board-state', 'data-virtual': 'program' }, icon('check'), h('span', {}, 'Programs run on this board inside Anu.'))
      : h('p', { class: 'board-state', 'data-virtual': 'information' }, icon('info'), h('span', {}, 'Information only: programs do not run on this board in Anu yet. It can be looked at here, and a real one can be programmed from the Code screen.'));

  /** What the board in the circuit is doing: live numbers that fill themselves in. */
  const liveSection = (pin: BoardPin | undefined): HTMLElement | null => {
    refreshLive = () => {};
    const def = partFor(board, parts);
    if (!def) return null;
    const part = inCircuit(board);
    if (!part) return section('In the circuit', h('p', { class: 'soft' }, `The circuit has no ${def.name} yet. Add one to see its pins working.`), h('div', { class: 'buttons' }, buttons.add));
    const onPart = pin === undefined || def.pins.some((p) => p.id === pin.id);
    const [volts, amps, power, program, lamp, joined] = [h('dd', { 'data-reading': 'volts' }), h('dd', { 'data-reading': 'amps' }), h('dd', { 'data-reading': 'power' }), h('dd', { 'data-reading': 'program' }), h('dd', { 'data-reading': 'light' }), h('p', {})];
    const lit = board.solids.find((s) => s.light && s.light.from !== 'power');
    refreshLive = () => {
      const now = inCircuit(board);
      if (!now) return;
      setText(power, live.on ? (live.trouble ?? (live.paused ? 'On, paused' : 'On')) : 'Off');
      if (pin && onPart) {
        const end = { part: now.id, pin: pin.id };
        const measured = live.volts(end);
        setText(volts, !live.on ? '—' : Number.isFinite(measured) ? reading(measured, 'V') : 'Not held by anything');
        setText(amps, live.on ? reading(live.amps(now.id, pin.id), 'A') : '—');
        const others = joinedTo(editor.circuit, editor.defOf, live.nets, end);
        setText(joined, others.length ? `Joined to ${listWords(others)}.` : 'Nothing is joined to this pin.');
      } else if (!pin) {
        setText(program, live.programOn(now.id) || 'None. Build and run one on the Code screen.');
        setText(lamp, live.on && live.glow(now.id) > LIT ? 'On' : 'Off');
      }
    };
    const row = (name: string, value: HTMLElement): HTMLElement => h('div', {}, h('dt', {}, name), value);
    return h(
      'section',
      { class: 'board-live' },
      h('h3', {}, `Now, on ${part.label} in the circuit`),
      pin && !onPart
        ? h('p', { class: 'soft' }, `${part.label} in the circuit has no pin ${pin.name}.${pin.warning === undefined ? '' : ` ${pin.warning}`}`)
        : h('dl', { class: 'board-readings' }, row('Power', power), ...(pin ? [row('Voltage', volts), row('Current into the pin', amps)] : [row('Program', program), ...(lit ? [row(lit.name?.split(',')[0] ?? 'Light', lamp)] : [])])),
      pin && onPart && joined,
      h('div', { class: 'buttons' }, buttons.power, buttons.circuit),
    );
  };

  const forPin = (pin: BoardPin): Child[] => {
    const notes = notesOf(board.id);
    const limits = limitsOf(pin, notes.usualAmps !== undefined);
    const usual = notes.usualAmps !== undefined && pin.amps !== null && pin.amps > 0;
    return [
      h('div', { class: 'board-head' }, h('h2', {}, pin.name), h('span', { class: 'board-kind', 'data-kind': pin.kind }, KIND_NAME[pin.kind])),
      h('p', { class: 'soft' }, `A pin of the ${board.name}.${pin.chip === undefined ? '' : ` On the chip it is ${pin.chip}.`}`),
      pin.warning !== undefined && h('p', { class: 'board-warning' }, icon('warn'), h('span', {}, h('strong', {}, 'Warning: '), pin.warning)),
      liveSection(pin),
      section('Can do', bullets(pin.functions)),
      section(
        'Limits',
        h('dl', { class: 'board-facts' }, h('div', {}, h('dt', {}, 'Voltage'), h('dd', {}, limits.volts)), h('div', {}, h('dt', {}, 'Current'), h('dd', {}, limits.amps))),
        usual && h('p', { class: 'soft' }, notes.usualAmps),
      ),
      section('Where this comes from', sourceList(board.sources)),
      h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'button small', onclick: () => pick(null) }, 'About the whole board')),
    ];
  };

  const forBoard = (): Child[] => {
    const notes = notesOf(board.id);
    return [
      h('h2', {}, board.name),
      h('p', {}, board.about),
      state(),
      liveSection(undefined),
      h('p', { class: 'soft' }, 'Click a pin on the board or in the table to see what it can do.'),
      section('Take care', bullets(board.warnings, true)),
      section(
        'Facts',
        h('dl', { class: 'board-facts' }, ...board.facts.map((f) => h('div', {}, h('dt', {}, f.name), h('dd', {}, f.value, ' ', h('span', { class: 'board-ref' }, h('span', { class: 'unseen' }, 'source '), `[${f.source + 1}]`))))),
      ),
      section('Estimated, not measured', bullets([...notes.estimated, DRAWN])),
      section('Sources', sourceList(board.sources), h('p', { class: 'soft' }, 'The maker’s page: ', h('span', { class: 'board-url' }, board.page))),
    ];
  };

  let shownFor = '';
  const showInfo = (): void => {
    const pin = pinOf(picked);
    const key = `${board.id} ${pin?.id ?? ''} ${inCircuit(board)?.id ?? ''}`;
    if (key !== shownFor) {
      shownFor = key;
      body.replaceChildren(...(pin ? forPin(pin) : forBoard()).filter((c): c is Node => c instanceof Node));
      body.scrollTop = 0;
    }
    refreshLive();
  };

  // Picking

  const point = (pin: string | null): void => {
    if (pin === pointed) return;
    pointed = pin;
    picture?.point(pin);
    for (const row of rows.children) attr(row, 'data-pointed', row.getAttribute('data-pin') === pin && pin !== null ? 'true' : null);
  };
  /** The picked pin has its mark in the circuit too, on the board that is found there. */
  const markInCircuit = (): void => {
    const [part, pin] = [inCircuit(board), pinOf(picked)];
    const onPart = pin !== undefined && partFor(board, parts)?.pins.some((p) => p.id === pin.id);
    markPin(part && pin && onPart ? { part: part.id, pin: pin.id } : null);
  };
  /** `fromModel`: picked on the board itself, so the table has to bring its row into view. */
  const pick = (pin: string | null, fromModel = false): void => {
    picked = pinOf(pin)?.id ?? null;
    const chosen = pinOf(picked);
    if (chosen && !listed().some((p) => p.id === picked)) {
      // The pin is hidden by the search or the filter: show all pins again, so the table has it.
      search.value = '';
      filter = 'all';
      showFilters();
    }
    list();
    picture?.mark(picked);
    showInfo();
    if (fromModel && picked !== null) rows.querySelector(`[data-pin="${picked}"]`)?.scrollIntoView({ block: 'nearest' });
    markInCircuit();
    if (chosen) say(pinLine(chosen));
  };

  const choice = h('select', { class: 'field', id: 'board-choice', onchange: () => choose(choice.value) }, ...BOARDS.map((b) => h('option', { value: b.id }, b.name)));
  const badge = h('span', { class: 'board-badge' });
  const choose = (id: string, pin?: string): void => {
    board = BOARDS.find((b) => b.id === id) ?? board;
    choice.value = board.id;
    attr(badge, 'data-virtual', board.virtual);
    badge.replaceChildren(icon(board.virtual === 'program' ? 'check' : 'info'), h('span', {}, board.virtual === 'program' ? 'Runs programs' : 'Information only'));
    attr(note, 'hidden', board.virtual === 'program');
    [picked, pointed, filter] = [null, null, 'all'];
    search.value = '';
    showFilters();
    showBoard();
    pick(pin ?? null);
    commands.refreshed.emit();
  };

  // What the user can do

  const add = (): void => {
    const def = partFor(board, parts);
    if (!def) return;
    const box = joinBoxes(sceneOf(editor.circuit, editor.defOf).parts.map((p) => p.box));
    const own = symbolBox(def);
    const at = box ? { x: Math.ceil(box.right + 4 - own.left), y: Math.round((box.top + box.bottom) / 2) } : { x: 0, y: 0 };
    const id = editor.run(`Add ${def.name}`, { do: 'add-part', type: def.type, at })?.find((c) => c.table === 'parts')?.id;
    const part = id === undefined ? undefined : editor.circuit.parts.get(id);
    if (!part) return;
    editor.pick([part.id]);
    flash(`${def.name} is in the circuit now, as ${part.label}.`);
  };
  const toCircuit = (): void => {
    const part = inCircuit(board);
    if (!part) return;
    editor.pick([part.id]);
    // The mark may be gone since the pin was picked, for example by an Undo that brought the board back.
    markInCircuit();
    showCircuit();
  };
  const step = (back: boolean): void => {
    const next = stepPin(listed(), picked, back);
    if (next) pick(next.id, true);
  };
  const turnTo = (name: ViewName): void => view3d?.view(name);
  const has3d = (): boolean => view3d !== null;
  commands.addFor(
    'boards',
    { id: 'board-whole', name: 'Show the whole board', group: 'View', keys: ['Home', '0'], words: ['reset', 'fit', '3d'], icon: 'fit', run: () => turnTo('start'), ready: has3d },
    { id: 'board-top', name: 'Look from the top', group: 'View', keys: ['T'], words: ['above', '3d'], run: () => turnTo('top'), ready: has3d },
    { id: 'board-front', name: 'Look from the front', group: 'View', keys: ['F'], words: ['3d'], run: () => turnTo('front'), ready: has3d },
    { id: 'board-side', name: 'Look from the side', group: 'View', keys: ['S'], words: ['3d'], run: () => turnTo('side'), ready: has3d },
    { id: 'board-under', name: 'Look from below', group: 'View', keys: ['U'], words: ['under', 'bottom', '3d'], run: () => turnTo('under'), ready: has3d },
    { id: 'board-closer', name: 'Zoom in on the board', group: 'View', keys: ['+', '='], icon: 'plus', run: () => view3d?.zoom(1.3), ready: has3d },
    { id: 'board-further', name: 'Zoom out of the board', group: 'View', keys: ['-'], icon: 'minus', run: () => view3d?.zoom(1 / 1.3), ready: has3d },
    { id: 'board-next', name: 'Pick the next pin', group: 'View', keys: ['N'], words: ['keyboard'], run: () => step(false) },
    { id: 'board-last', name: 'Pick the pin before', group: 'View', keys: ['Shift+N'], words: ['keyboard'], run: () => step(true) },
    { id: 'board-find', name: 'Search the pins of the board', group: 'View', keys: ['/'], icon: 'search', run: () => search.focus() },
    { id: 'board-add', name: 'Add this board to the circuit', group: 'Circuit', words: ['place', 'put'], icon: 'plus', run: add, ready: () => partFor(board, parts) !== undefined && !editor.readOnly },
    { id: 'board-circuit', name: 'Show this board in the circuit', group: 'Circuit', icon: 'circuit', run: toCircuit, ready: () => inCircuit(board) !== undefined },
  );

  const look = (id: string, label: string): HTMLElement => commands.button(id, { label, class: 'tool' });
  // Made once and moved into whatever the details show: a button made again and again would never be let go.
  const buttons = {
    add: commands.button('board-add', { label: 'Add to the circuit', class: 'button small main' }),
    power: commands.button('power', { label: 'Power', class: 'button small' }),
    circuit: commands.button('board-circuit', { label: 'Show in the circuit', class: 'button small' }),
  };
  const el = h(
    'main',
    { class: 'boards' },
    h(
      'div',
      { class: 'board-bar' },
      h('label', { class: 'inline', for: 'board-choice' }, 'Board', choice),
      badge,
      h('span', { class: 'gap' }),
      h(
        'div',
        { class: 'tools', role: 'group', 'aria-label': 'Look at the board' },
        look('board-whole', 'Whole'),
        look('board-top', 'Top'),
        look('board-front', 'Front'),
        look('board-side', 'Side'),
        look('board-under', 'Below'),
        commands.button('board-closer', { bare: true }),
        commands.button('board-further', { bare: true }),
      ),
      commands.button('board-add', { label: 'Add to the circuit', class: 'button' }),
    ),
    h('section', { class: 'board-pins', 'aria-label': 'Pins' }, h('div', { class: 'search' }, icon('search'), search), filters, count, h('div', { class: 'scroll' }, table)),
    stage,
    info,
  );

  // What happens elsewhere

  let circuitBoards = '';
  editor.changed.on(() => {
    // A board put into the circuit is the board to look at, unless the one shown is there too.
    const there = BOARDS.filter((b) => inCircuit(b)).map((b) => b.id);
    const first = there[0];
    if (there.join() !== circuitBoards && first !== undefined && !there.includes(board.id)) choose(first);
    circuitBoards = there.join();
    soon(showInfo);
    commands.refreshed.emit();
  });
  editor.pickedChanged.on(() => soon(showInfo));
  let lastLive = 0;
  let late: ReturnType<typeof setTimeout> | undefined;
  live.changed.on(() => {
    if (el.hidden) return;
    // The light blinks with every frame; the numbers follow no faster than they can be read.
    light();
    clearTimeout(late);
    const wait = lastLive + EVERY - performance.now();
    if (wait > 0) late = setTimeout(() => soon(refreshLive), wait);
    else {
      lastLive = performance.now();
      refreshLive();
    }
  });
  live.stateChanged.on(() => {
    light();
    soon(refreshLive);
  });
  themeChanged.on(() => picture?.themed?.());

  choose(board.id);
  circuitBoards = BOARDS.filter((b) => inCircuit(b)).map((b) => b.id).join();
  void start();

  return {
    el,
    shown: () => {
      light();
      showInfo();
    },
    escape: () => pick(null),
    show: (id, pin) => choose(id, pin),
  };
}

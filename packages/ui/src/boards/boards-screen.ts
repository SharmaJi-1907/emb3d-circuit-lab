// The Library screen: every board, chip and part to look up, to turn and look at in 3D, with its pins and its data sheet.
// The list, the picture and the data sheet always show the same thing, and the same pin. When the open circuit has it,
// the live voltages and currents and the lights on a board come from the same frames as the Design screen.
import { BOARDS, notesOf } from '@anu/boards';
import type { Part, PartDef } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import type { Screen } from '../app/screens.ts';
import { themeChanged } from '../app/theme.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { sceneOf, symbolBox } from '../logic/scene.ts';
import { joinBoxes } from '../logic/view.ts';
import { makeFlat } from './flat.ts';
import { makeItemList } from './item-list.ts';
import { itemsOf, type Item, type ItemPin } from './items.ts';
import { makeLabels } from './labels.ts';
import type { BoardLight } from './model.ts';
import type { ViewName } from './orbit.ts';
import { makePinTable } from './pin-table.ts';
import { KIND_NAME, pinLine } from './pins.ts';
import type { Target } from './shape.ts';
import { makeSheet, useOf } from './sheet.ts';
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
  /** Shows a board by its id or a part by its type, and picks one of its pins when asked. An id nobody knows changes nothing. */
  show(id: string, pin?: string): void;
}

/** What the screen needs from a picture, 3D or flat. */
type Picture = Pick<View3d, 'show' | 'mark' | 'point' | 'lights'>;

/** Live numbers change this often. Faster cannot be read. */
const EVERY = 120;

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
  const items = itemsOf(BOARDS, parts);
  /** The part of the circuit that is this one: the picked one, or the first of its kind. */
  const inCircuit = ({ def }: Item): Part | undefined => {
    if (!def) return undefined;
    const chosen = editor.onlyPart === undefined ? undefined : editor.circuit.parts.get(editor.onlyPart);
    return chosen?.type === def.type ? chosen : [...editor.circuit.parts.values()].find((p) => p.type === def.type);
  };
  const boardsThere = (): Item[] => items.filter((i) => i.board && inCircuit(i));

  // The first board of the circuit, so the screen opens on what the user is working with.
  let item: Item = boardsThere()[0] ?? items.find((i) => i.id === 'uno') ?? items[0]!;
  let picked: string | null = null;
  let pointed: string | null = null;
  let view3d: View3d | null = null;
  let flatOn = false;
  let namesOn = true;

  const pinOf = (id: string | null): ItemPin | undefined => item.pins.find((p) => p.id === id);

  // The pictures

  const canvas = h('canvas', { class: 'board-canvas', tabindex: 0, role: 'application', 'aria-describedby': 'board-keys' });
  const loading = h('p', { class: 'soft board-loading', role: 'status' }, 'Loading the 3D view…');
  const why = h('p', { class: 'board-why', role: 'note', hidden: true });
  const tip = h('div', { class: 'board-tip', hidden: true });
  const keys = h('p', { id: 'board-keys', class: 'board-keys' }, 'Drag to turn, wheel to zoom, Shift and drag to move. N picks the next pin.');
  const noteWords = h('span', {});
  const note = h('p', { class: 'board-note', role: 'note' }, icon('info'), noteWords);

  const over = (target: Target | null, x: number, y: number): void => {
    const pin = target?.pin === undefined ? undefined : pinOf(target.pin);
    const solid = target?.solid === undefined ? '' : (item.board?.solids[target.solid]?.name ?? '');
    const name = pin ? `${pin.name}: ${KIND_NAME[pin.kind].toLowerCase()}${pin.functions[0] === undefined ? '' : `. ${pin.functions[0]}`}` : solid;
    point(pin?.id ?? null);
    attr(stage, 'data-over', pin ? 'pin' : null);
    attr(tip, 'hidden', name === '');
    if (name === '') return;
    setText(tip, name);
    const box = stage.getBoundingClientRect();
    const [left, top] = [Math.min(box.width - tip.offsetWidth - 8, Math.max(8, x - box.left + 14)), y - box.top > 60 ? y - box.top - tip.offsetHeight - 12 : y - box.top + 22];
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };
  const pickOnModel = (pin: string): void => pick(pin === picked ? null : pin, true);
  const events = { over, pick: pickOnModel };
  const flat = makeFlat(events);
  const labels = makeLabels({ over: (pin) => point(pin), pick: pickOnModel });
  const pictures: Picture[] = [flat];
  const stage = h('div', { class: 'board-stage' }, canvas, labels.el, flat.el, loading, why, note, keys, tip);

  const showItem = (): void => {
    for (const picture of pictures) {
      picture.show(item, (item.board && notesOf(item.board.id).colour) ?? 'green');
      picture.mark(picked);
    }
    attr(canvas, 'aria-label', `3D model of the ${item.name}`);
    light();
  };
  /** Which of the two is in front. The other is kept, so the same pin and the same view are there when it comes back. */
  const showFlat = (on: boolean): void => {
    flatOn = on || view3d === null;
    attr(stage, 'data-view', flatOn ? 'flat' : '3d');
    over(null, 0, 0);
    commands.refreshed.emit();
  };
  const no3d = (reason: string): void => {
    setText(why, `${reason} The Library shows everything flat from above instead. The pins, the table and the details work the same.`);
    attr(why, 'hidden', false);
    showFlat(true);
  };
  const start = async (): Promise<void> => {
    const can = ask3d();
    if ('why' in can) no3d(can.why);
    else {
      try {
        const { makeView3d } = await import('./view3d.ts');
        view3d = makeView3d(canvas, labels, events, can.soft);
        pictures.push(view3d);
        view3d.names(namesOn);
        showFlat(flatOn);
      } catch {
        no3d('The 3D view could not be started on this computer.');
      }
    }
    loading.remove();
    showItem();
    // Without 3D the list keeps its symbols.
    if (view3d) list.makePictures();
    commands.refreshed.emit();
  };

  // The lights on the board

  const levelOf = (light: BoardLight): number => {
    const [part, { board }] = [inCircuit(item), item];
    if (!part || !board || !live.on || live.frame === null) return 0;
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
  const light = (): void => {
    for (const picture of pictures) picture.lights(levelOf);
  };

  // Picking

  const point = (pin: string | null): void => {
    if (pin === pointed) return;
    pointed = pin;
    for (const picture of pictures) picture.point(pin);
    table.point(pin);
  };
  /** The picked pin has its mark in the circuit too, on the part that is found there. */
  const markInCircuit = (): void => {
    const [part, pin] = [inCircuit(item), pinOf(picked)];
    const onPart = pin !== undefined && item.def?.pins.some((p) => p.id === pin.id);
    markPin(part && pin && onPart ? { part: part.id, pin: pin.id } : null);
  };
  const showSheet = (): void => sheet.show(item, pinOf(picked));
  /** `fromModel`: picked on the picture itself, so the table has to bring its row into view. */
  const pick = (pin: string | null, fromModel = false): void => {
    const chosen = pinOf(pin);
    picked = chosen?.id ?? null;
    if (chosen) sheet.openPins();
    for (const picture of pictures) picture.mark(picked);
    // The card of the pin takes its room first, so that the row is brought into what is left.
    showSheet();
    table.mark(picked, fromModel);
    markInCircuit();
    if (chosen) say(pinLine(chosen));
  };

  const list = makeItemList(items, (id) => choose(id));
  const table = makePinTable({ pick: (pin) => pick(pin), point });
  const choose = (id: string, pin?: string): void => {
    const next = items.find((i) => i.id === id) ?? items.find((i) => i.def?.type === id);
    if (!next) return;
    item = next;
    attr(note, 'hidden', item.board?.virtual !== 'information');
    setText(noteWords, useOf(item)?.words ?? '');
    [picked, pointed] = [null, null];
    over(null, 0, 0);
    list.mark(item.id);
    table.show(item);
    showItem();
    pick(pin ?? null);
    commands.refreshed.emit();
  };

  // What the user can do

  const add = (): void => {
    const { def } = item;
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
    const part = inCircuit(item);
    if (!part) return;
    editor.pick([part.id]);
    // The mark may be gone since the pin was picked, for example by an Undo that brought the part back.
    markInCircuit();
    showCircuit();
  };
  const step = (back: boolean): void => {
    const next = table.step(back);
    if (next) pick(next.id, true);
  };
  const showNames = (): void => {
    namesOn = !namesOn;
    view3d?.names(namesOn);
    commands.refreshed.emit();
  };
  const turnTo = (name: ViewName): void => {
    if (flatOn) showFlat(false);
    view3d?.view(name);
  };
  const has3d = (): boolean => view3d !== null;
  const in3d = (): boolean => view3d !== null && !flatOn;
  commands.addFor(
    'boards',
    { id: 'board-3d', name: 'Show it in 3D', group: 'View', words: ['model'], run: () => showFlat(false), ready: has3d, isOn: () => !flatOn },
    { id: 'board-flat', name: 'Show the flat pinout', group: 'View', keys: ['D'], words: ['pins', 'drawing', '2d'], run: () => showFlat(!flatOn), isOn: () => flatOn },
    { id: 'board-names', name: 'Show the names of the pins', group: 'View', keys: ['L'], words: ['labels'], run: showNames, ready: in3d, isOn: () => namesOn && !flatOn },
    { id: 'board-whole', name: 'Show all of it', group: 'View', keys: ['Home', '0'], words: ['reset', 'fit', '3d'], icon: 'fit', run: () => turnTo('start'), ready: has3d },
    { id: 'board-top', name: 'Look from the top', group: 'View', keys: ['T'], words: ['above', '3d'], run: () => turnTo('top'), ready: has3d },
    { id: 'board-front', name: 'Look from the front', group: 'View', keys: ['F'], words: ['3d'], run: () => turnTo('front'), ready: has3d },
    { id: 'board-back', name: 'Look from the back', group: 'View', keys: ['B'], words: ['3d', 'behind'], run: () => turnTo('back'), ready: has3d },
    { id: 'board-side', name: 'Look from the side', group: 'View', keys: ['S'], words: ['3d'], run: () => turnTo('side'), ready: has3d },
    { id: 'board-under', name: 'Look from below', group: 'View', keys: ['U'], words: ['under', 'bottom', '3d'], run: () => turnTo('under'), ready: has3d },
    { id: 'board-closer', name: 'Zoom in', group: 'View', keys: ['+', '='], icon: 'plus', run: () => view3d?.zoom(1.3), ready: in3d },
    { id: 'board-further', name: 'Zoom out', group: 'View', keys: ['-'], icon: 'minus', run: () => view3d?.zoom(1 / 1.3), ready: in3d },
    { id: 'board-next', name: 'Pick the next pin', group: 'View', keys: ['N'], words: ['keyboard'], run: () => step(false) },
    { id: 'board-last', name: 'Pick the pin before', group: 'View', keys: ['Shift+N'], words: ['keyboard'], run: () => step(true) },
    { id: 'board-find', name: 'Search the Library', group: 'View', keys: ['/'], icon: 'search', run: () => list.focus() },
    { id: 'board-add', name: 'Put it in my circuit', group: 'Circuit', words: ['place', 'add'], icon: 'plus', run: add, ready: () => item.def !== undefined && !editor.readOnly },
    { id: 'board-circuit', name: 'Show it in the circuit', group: 'Circuit', icon: 'circuit', run: toCircuit, ready: () => inCircuit(item) !== undefined },
  );

  const look = (id: string, label: string): HTMLElement => commands.button(id, { label, class: 'tool' });
  /** One set for the tab "About" and one for the picked pin: both can be there at once. */
  const nowButtons = (): { readonly power: HTMLElement; readonly circuit: HTMLElement } => ({
    power: commands.button('power', { label: 'Power', class: 'button small' }),
    circuit: commands.button('board-circuit', { label: 'Show in the circuit', class: 'button small' }),
  });
  const sheet = makeSheet({
    editor,
    live,
    table,
    buttons: { add: commands.button('board-add', { class: 'button main' }), about: nowButtons(), pin: nowButtons() },
    inCircuit: () => inCircuit(item),
    unpick: () => pick(null),
  });
  const el = h(
    'main',
    { class: 'boards' },
    list.el,
    h(
      'section',
      { class: 'board-middle', 'aria-label': 'Picture' },
      h(
        'div',
        { class: 'board-bar' },
        h('div', { class: 'segments', role: 'group', 'aria-label': 'Kind of picture' }, look('board-3d', '3D'), look('board-flat', 'Pinout')),
        h(
          'div',
          { class: 'tools', role: 'group', 'aria-label': 'Look at it' },
          look('board-top', 'Top'),
          look('board-front', 'Front'),
          look('board-back', 'Back'),
          look('board-side', 'Side'),
          look('board-under', 'Below'),
          look('board-names', 'Names'),
        ),
        h('span', { class: 'gap' }),
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Size' }, commands.button('board-whole', { bare: true }), commands.button('board-closer', { bare: true }), commands.button('board-further', { bare: true })),
      ),
      stage,
    ),
    sheet.el,
  );

  // What happens elsewhere

  let circuitBoards = '';
  editor.changed.on(() => {
    // A board put into the circuit is the board to look at, unless the one shown is there too, or a part is being looked up.
    const there = boardsThere().map((i) => i.id);
    const first = there[0];
    if (there.join() !== circuitBoards && first !== undefined && item.board && !there.includes(item.id)) choose(first);
    circuitBoards = there.join();
    soon(showSheet);
    commands.refreshed.emit();
  });
  editor.pickedChanged.on(() => soon(showSheet));
  let lastLive = 0;
  let late: ReturnType<typeof setTimeout> | undefined;
  live.changed.on(() => {
    if (el.hidden) return;
    // The light blinks with every frame; the numbers follow no faster than they can be read.
    light();
    clearTimeout(late);
    const wait = lastLive + EVERY - performance.now();
    if (wait > 0) late = setTimeout(() => soon(sheet.refresh), wait);
    else {
      lastLive = performance.now();
      sheet.refresh();
    }
  });
  live.stateChanged.on(() => {
    light();
    soon(sheet.refresh);
  });
  themeChanged.on(() => view3d?.themed());

  choose(item.id);
  circuitBoards = boardsThere().map((i) => i.id).join();
  void start();

  return {
    el,
    shown: () => {
      light();
      showSheet();
    },
    escape: () => pick(null),
    show: choose,
  };
}

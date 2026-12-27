// The circuit lab: puts its pieces together and gives them their commands, keys and pointer events.
import type { PartDef } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import { buildExample, EXAMPLES, type Example } from '../app/examples.ts';
import type { Files } from '../app/files.ts';
import type { Live } from '../app/live.ts';
import type { Run } from '../app/run.ts';
import type { Screen } from '../app/screens.ts';
import { makeBench } from '../bench/index.ts';
import { attr, h, isTyping, setText } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { welcome } from '../learn/welcome.ts';
import { joinBoxes, rounded, WheelKind } from '../logic/view.ts';
import { CanvasView } from './canvas-view.ts';
import { makeDrawer } from './drawer.ts';
import { Inspector } from './inspector.ts';
import { Library } from './library.ts';
import { hint, legend, pointerNote, sliderPopup } from './over-page.ts';
import { Scope } from './scope.ts';
import { TextList } from './text-list.ts';
import { Tools } from './tools.ts';
import { makeViews } from './views.ts';
import { Warnings } from './warnings.ts';

export interface CircuitParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly files: Files;
  readonly commands: Commands;
  readonly parts: readonly PartDef[];
  /** Speaks to people who use a screen reader. */
  say(text: string): void;
  /** The serial monitor of the Code screen, to show in the drawer here. Null: there is none to borrow. */
  serial(): HTMLElement | null;
  tour(): void;
  showExamples(): void;
  showCode(): void;
  /** Opens the Library screen on a part or a board. */
  showInLibrary(type: string): void;
  /** Run and Stop: the power, and the program of a board with it. */
  readonly run: Run;
}

export interface CircuitScreen extends Screen {
  /** What this screen has to say in the window's status bar. */
  readonly status: readonly HTMLElement[];
  place(def: PartDef): void;
  example(example: Example): Promise<void>;
}

export function circuitScreen({ editor, live, files, commands, parts, say, serial, tour, showExamples, showCode, showInLibrary, run }: CircuitParts): CircuitScreen {
  const view = new CanvasView(editor, live);
  const tools = new Tools(editor, live, view);
  view.attach(tools);
  const { surface } = view;
  const toPage = (): void => surface.focus({ preventScroll: true });
  let space = false;

  const place = (def: PartDef): void => {
    tools.startPlacing(def, rounded(view.middle()));
    toPage();
  };
  const example = async (x: Example): Promise<void> => {
    const empty = editor.circuit.parts.size + editor.circuit.wires.size === 0;
    if (!empty && !(await files.fresh())) return;
    const untouched = !files.onDisk && !editor.doc.dirty;
    if (!editor.run(`Example: ${x.name}`, buildExample(x))) return;
    // Not the user's own work yet, so closing it asks nothing.
    if (untouched) editor.doc.beginSave()();
    files.changed.emit();
    if (x.scope) {
      drawer.open('scope');
      scope.setTime(x.scope.time, x.scope.trigger ? { channel: x.scope.trigger, level: x.scope.level ?? 0, slope: 'rise' } : null);
      scope.setVolts(x.scope.volts);
    }
    view.fit();
    toPage();
    say(`Example ${x.name} is ready. Switch the power on.`);
  };

  commands.addFor(
    'circuit',
    { id: 'power', name: 'Power on or off', group: 'Power', keys: ['P'], words: ['run', 'start', 'stop', 'switch', 'simulate'], icon: 'power', run: () => run.toggle(), isOn: () => live.on },
    { id: 'pause', name: 'Pause', group: 'Power', words: ['freeze', 'continue'], icon: 'pause', run: () => live.setPaused(!live.paused), ready: () => live.on, isOn: () => live.paused },
    { id: 'reset', name: 'Back to time zero', group: 'Power', words: ['reset', 'restart', 'empty'], icon: 'reset', run: () => live.reset(), ready: () => live.on },
    { id: 'pointer', name: 'Pick and move', group: 'Circuit', keys: ['V'], words: ['select', 'pointer'], icon: 'pointer', run: () => void tools.cancel(), isOn: () => tools.mode.kind === 'idle' },
    { id: 'wire', name: 'Draw a wire', group: 'Circuit', keys: ['W'], words: ['connect', 'join'], icon: 'wire', run: () => (tools.startWire(), toPage()), isOn: () => tools.mode.kind === 'wire' },
    { id: 'turn', name: 'Turn', group: 'Circuit', keys: ['R'], words: ['rotate'], icon: 'turn', run: () => tools.turn(), ready: () => editor.picked.size > 0 || tools.mode.kind === 'place' },
    { id: 'mirror', name: 'Mirror', group: 'Circuit', keys: ['M'], words: ['flip'], icon: 'mirror', run: () => tools.mirror(), ready: () => editor.picked.size > 0 || tools.mode.kind === 'place' },
    { id: 'delete', name: 'Delete', group: 'Edit', keys: ['Delete', 'Backspace'], words: ['remove', 'erase'], icon: 'bin', run: () => editor.remove(), ready: () => editor.picked.size > 0 },
    { id: 'duplicate', name: 'Duplicate', group: 'Edit', keys: ['Ctrl+D'], words: ['copy'], icon: 'copies', run: () => tools.duplicate(), ready: () => editor.picked.size > 0 },
    { id: 'copy', name: 'Copy', group: 'Edit', keys: ['Ctrl+C'], native: true, run: () => void document.execCommand('copy'), ready: () => editor.picked.size > 0 },
    { id: 'cut', name: 'Cut', group: 'Edit', keys: ['Ctrl+X'], native: true, run: () => void document.execCommand('cut'), ready: () => editor.picked.size > 0 },
    { id: 'paste', name: 'Paste', group: 'Edit', keys: ['Ctrl+V'], native: true, run: () => tools.paste() },
    { id: 'pick-all', name: 'Pick everything', group: 'Edit', keys: ['Ctrl+A'], words: ['select all'], run: () => editor.pickAll() },
    { id: 'zoom-in', name: 'Zoom in', group: 'View', keys: ['+', '='], icon: 'plus', run: () => view.zoom(1.25) },
    { id: 'zoom-out', name: 'Zoom out', group: 'View', keys: ['-'], icon: 'minus', run: () => view.zoom(0.8) },
    { id: 'fit', name: 'Show everything', group: 'View', keys: ['F'], words: ['fit', 'zoom'], icon: 'fit', run: () => view.fit() },
    { id: 'show-volts', name: 'Show volts on the wires', group: 'View', words: ['voltage', 'labels', 'numbers'], run: () => ((view.showVolts = !view.showVolts), view.redraw()), isOn: () => view.showVolts },
    { id: 'text-list', name: 'Circuit as text', group: 'View', keys: ['L'], words: ['list', 'accessible', 'read'], icon: 'list', run: () => showList(!list.open), isOn: () => list.open },
    { id: 'clip-1', name: 'Clip channel 1 on', group: 'Circuit', keys: ['1'], words: ['oscilloscope', 'measure', 'probe'], run: () => (tools.startProbe(1), toPage()) },
    { id: 'clip-2', name: 'Clip channel 2 on', group: 'Circuit', keys: ['2'], words: ['oscilloscope', 'measure', 'probe'], run: () => (tools.startProbe(2), toPage()) },
    { id: 'scope-auto', name: 'Oscilloscope: set up automatically', group: 'View', words: ['auto', 'scale'], run: () => scope.auto() },
    { id: 'next-pin', name: 'Go to the next pin', group: 'Circuit', keys: ['N'], words: ['keyboard'], run: () => (toPage(), tools.nextPin(false)) },
    { id: 'last-pin', name: 'Go to the pin before', group: 'Circuit', keys: ['Shift+N'], words: ['keyboard'], run: () => (toPage(), tools.nextPin(true)) },
    { id: 'find-part', name: 'Search the parts', group: 'Circuit', keys: ['/'], run: () => library.focus() },
    ...EXAMPLES.map((x) => ({ id: `example-${x.id}`, name: `Example: ${x.name}`, group: 'File' as const, words: ['open', 'learn'], run: () => void example(x) })),
  );

  const library = new Library(parts, {
    choose: place,
    dragStart: (def) => tools.startPlacing(def),
    drag: (e) => (overPage(e) ? tools.move(e) : tools.leave()),
    dragEnd: (e) => (e && overPage(e) ? tools.dropPlaced() : void tools.cancel()),
  });
  const inspector = new Inspector(editor, live, commands, showInLibrary);
  const scope = new Scope(editor, live, tools, commands);
  const warnings = new Warnings(editor, live);
  const list = new TextList(editor, live);
  const showList = (open: boolean): void => {
    list.show(open);
    if (!open) toPage();
    commands.refreshed.emit();
  };

  const tool = (id: string): HTMLElement => commands.button(id, { bare: true });
  const overPage = (e: PointerEvent): boolean => {
    const r = surface.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  };

  const help = h(
    'p',
    { id: 'page-help', class: 'unseen' },
    'Arrow keys move the pointer or what is picked. N goes to the next pin. Enter clicks. W draws a wire. L shows the circuit as text.',
  );
  const pageArea = h(
    'div',
    { class: 'page-area' },
    view.el,
    pointerNote(view, tools, live, editor),
    legend(view, live),
    hint(tools),
    sliderPopup(view, tools, editor),
    h('div', { class: 'page-tools', role: 'group', 'aria-label': 'View of the schematic' }, tool('fit'), tool('zoom-in'), tool('zoom-out'), tool('text-list')),
    welcome(editor, tools, { examples: showExamples, tour }),
    list.el,
    help,
  );

  // The serial monitor is the Code screen's. It is shown here while its tab is open, and taken back there when that screen comes.
  const serialPane = h('div', { class: 'drawer-serial' });
  const borrowSerial = (): void => {
    const monitor = serial();
    if (monitor) serialPane.replaceChildren(monitor);
    else serialPane.replaceChildren(h('p', { class: 'soft' }, 'The serial monitor shows what a board prints. It is on the Code screen.'), h('button', { type: 'button', class: 'button small', onclick: showCode }, icon('code'), h('span', {}, 'Open the Code screen')));
  };
  const drawer = makeDrawer(
    [
      { id: 'scope', name: 'Oscilloscope', icon: 'wave', el: scope.el },
      { id: 'serial', name: 'Serial monitor', icon: 'terminal', el: serialPane, opened: borrowSerial },
      { id: 'warnings', name: 'Warnings', icon: 'warn', el: warnings.el },
    ],
    () => commands.refreshed.emit(),
  );

  const bench = makeBench({ editor, live, commands, say });
  /** The card's width and the air round it. */
  const CARD = 324;
  const keepClear = (): void => {
    // Behind another screen the page has no width, which says nothing about the room it has.
    if (pageArea.clientWidth) view.leave(views.view === 'schematic' && pageArea.clientWidth > 3 * CARD ? CARD : 0);
  };
  // The bench brings its own commands. Its tool is only there while the bench is.
  const tidy = commands.list.some((c) => c.id === 'bench-tidy') ? commands.button('bench-tidy', { label: 'Tidy up' }) : null;
  const views = makeViews(pageArea, bench, commands, (now) => {
    say(`View: ${now === 'bench' ? '3D breadboard' : now === 'both' ? 'schematic and 3D breadboard' : 'schematic'}`);
    if (tidy) attr(tidy, 'hidden', now === 'schematic');
    keepClear();
    if (now !== 'bench') toPage();
  });
  if (tidy) attr(tidy, 'hidden', views.view === 'schematic');
  // With the schematic alone, the card floats over its right edge: a circuit is fitted beside that place, if the page is wide enough to spare it.
  new ResizeObserver(keepClear).observe(pageArea);
  keepClear();
  views.el.append(inspector.el);
  /** What is picked never lies under its own card: the page moves it out, the shorter way, as soon as the pointer lets go. */
  const clearOfCard = (): void => {
    if (pressed || inspector.el.hidden || tools.mode.kind !== 'idle') return;
    const box = joinBoxes(tools.scene.parts.filter((p) => editor.picked.has(p.part.id)).map((p) => p.box));
    const [card, area] = [inspector.el.getBoundingClientRect(), view.surface.getBoundingClientRect()];
    if (!box || card.left >= area.right || !card.height) return;
    const air = 2 * view.scale;
    const [from, to] = [view.toArea({ x: box.left, y: box.top }), view.toArea({ x: box.right, y: box.bottom })];
    const [dx, dy] = [card.left - area.left - air - to.x, card.top - area.top - air - to.y];
    if (dx >= 0 || dy >= 0) return;
    // Only if the part is then still in sight; a part larger than the free room stays where it is.
    if (from.y + dy >= 0 && (dy > dx || from.x + dx < 0)) view.panBy(0, dy);
    else if (from.x + dx >= 0) view.panBy(dx, 0);
  };
  let pressed = false;
  addEventListener('pointerdown', () => (pressed = true), { capture: true });
  addEventListener('pointercancel', () => (pressed = false), { capture: true });
  addEventListener(
    'pointerup',
    () => {
      pressed = false;
      // After the click itself has been dealt with, so that the part is not moved from under a press that is still going on.
      requestAnimationFrame(clearOfCard);
    },
    { capture: true },
  );
  // The card came, or grew because another tab of it was opened.
  new ResizeObserver(clearOfCard).observe(inspector.el);
  editor.pickedChanged.on(() => requestAnimationFrame(clearOfCard));
  const toolbar = h(
    'div',
    { class: 'tool-row' },
    views.bar,
    h('span', { class: 'rule' }),
    h('div', { class: 'tools', role: 'group', 'aria-label': 'Drawing tools' }, tool('pointer'), commands.button('wire', { label: 'Wire' }), tool('turn'), tool('mirror'), tool('duplicate'), tool('delete')),
    h('span', { class: 'gap' }),
    tidy,
  );
  const el = h('main', { class: 'circuit' }, library.el, h('div', { class: 'work' }, toolbar, views.el, drawer.el));

  // The status bar
  const counts = h('span', { class: 'status-counts' });
  const warned = h('button', { type: 'button', class: 'status-button', 'data-status': 'warnings', title: 'Show the warnings', onclick: () => (commands.run('go-circuit'), drawer.open('warnings')) }, icon('warn'), h('span', {}, 'No warnings'));
  const zoom = h('button', { type: 'button', class: 'status-button', 'data-status': 'zoom', title: 'Zoom of the schematic. Click to show everything (F)', onclick: () => commands.run('fit') });
  const showZoom = (): void => setText(zoom, `${view.percent} %`);
  view.zoomed.on(showZoom);
  showZoom();
  warnings.counted.on(({ count, worst }) => {
    const words = count === 0 ? 'No warnings' : `${count} ${count === 1 ? 'warning' : 'warnings'}`;
    setText(warned.lastElementChild ?? warned, words);
    attr(warned, 'data-level', worst === 'info' ? null : worst);
    drawer.note('warnings', count ? String(count) : '', worst === 'info' ? null : worst);
  });

  // The pointer
  surface.addEventListener('pointerdown', (e) => {
    toPage();
    surface.setPointerCapture(e.pointerId);
    if (e.button === 1) e.preventDefault();
    tools.down(e, space);
  });
  surface.addEventListener('pointermove', (e) => tools.move(e));
  surface.addEventListener('pointerup', (e) => tools.up(e));
  surface.addEventListener('pointercancel', () => tools.cancel());
  surface.addEventListener('pointerleave', () => tools.leave());
  surface.addEventListener('contextmenu', (e) => e.preventDefault());
  const wheel = new WheelKind();
  surface.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // Pinching on a touchpad arrives as a wheel with Ctrl held.
      if (e.ctrlKey) view.zoom(Math.exp(-e.deltaY / (Math.abs(e.deltaY) >= 50 ? 400 : 100)), e);
      else if (wheel.isWheel(e)) view.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e);
      else view.panBy(-e.deltaX, -e.deltaY);
    },
    { passive: false },
  );

  // The keyboard, while the page has the focus
  const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  let pushing: string | undefined;
  surface.addEventListener('keydown', (e) => {
    const arrow = ARROWS[e.key];
    if (arrow && !e.ctrlKey && !e.altKey) {
      const by = e.shiftKey ? 5 : 1;
      tools.arrow({ x: arrow[0] * by, y: arrow[1] * by });
    } else if (e.key === 'Enter') {
      if (!e.repeat) {
        pushing = editor.onlyPart;
        tools.enter();
      }
    } else if (e.key === ' ') {
      space = true;
      attr(surface, 'data-pan', true);
    } else return;
    e.preventDefault();
  });
  const letGo = (): void => {
    space = false;
    attr(surface, 'data-pan', null);
    if (pushing) tools.release(pushing);
    pushing = undefined;
  };
  surface.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') letGo();
  });
  surface.addEventListener('blur', letGo);

  // After a click on a button the keys belong to the page again: R, Delete, Space and the arrows. Not after Enter on a
  // button, because then the user is walking through the buttons.
  document.addEventListener('click', (e) => {
    const button = e.target instanceof Element && e.target.closest('button[data-command]');
    if (button && e.detail > 0 && !el.hidden && !document.querySelector('dialog[open]') && !list.open) toPage();
  });

  // The clipboard. These events come from Ctrl+C, X and V, and need no permission.
  const ours = (e: ClipboardEvent): boolean => !el.hidden && !isTyping(e.target) && !document.querySelector('dialog[open]') && !getSelection()?.toString();
  for (const kind of ['copy', 'cut'] as const) {
    document.addEventListener(kind, (e) => {
      const text = ours(e) ? editor.copy() : null;
      if (text === null) return;
      e.clipboardData?.setData('text/plain', text);
      e.preventDefault();
      if (kind === 'cut') editor.remove();
    });
  }
  document.addEventListener('paste', (e) => {
    if (!ours(e)) return;
    e.preventDefault();
    tools.paste(e.clipboardData?.getData('text/plain') ?? '', tools.pointer ? rounded(tools.pointer) : undefined);
  });

  tools.changed.on(() => {
    attr(surface, 'data-mode', tools.mode.kind);
    attr(surface, 'data-over', tools.mode.kind === 'idle' ? (tools.hover?.on ?? null) : null);
    commands.refreshed.emit();
  });
  tools.spoke.on(say);
  warnings.appeared.on(say);
  // Something dangerous is shown at once, unless another instrument is being used.
  warnings.counted.on(({ worst }) => {
    if (worst === 'danger' && drawer.at === null) drawer.open('warnings');
  });
  warnings.chosen.on((ids) => {
    editor.pick(ids);
    view.reveal(new Set(ids));
  });
  list.chosen.on((id) => {
    editor.pick([id]);
    view.reveal(new Set([id]));
  });
  list.closed.on(() => showList(false));
  live.stateChanged.on(() => commands.refreshed.emit());
  editor.pickedChanged.on(() => commands.refreshed.emit());
  editor.replaced.on(() => view.fit());
  const describe = (): void => {
    const { parts: p, wires } = editor.circuit;
    const words = `${p.size} ${p.size === 1 ? 'part' : 'parts'} and ${wires.size} ${wires.size === 1 ? 'wire' : 'wires'}`;
    attr(surface, 'aria-label', p.size ? `Circuit with ${words}` : 'Circuit, empty page');
    setText(counts, p.size + wires.size ? words : 'Empty page');
  };
  editor.changed.on(describe);
  describe();
  // A clip that was just put on is why the oscilloscope is there.
  editor.changed.on((changes) => {
    if (changes.some((c) => c.table === 'probes' && c.after && !c.before)) drawer.open('scope');
  });

  // A part that came while another screen was in front (a board that Run added, an undo) is brought into sight on the way back.
  let arrived = new Set<string>();
  editor.changed.on((changes) => {
    if (el.hidden) for (const c of changes) if (c.table === 'parts' && !c.before) arrived.add(c.id);
  });

  // Another screen in front: the 3D breadboard stops drawing.
  new MutationObserver(() => {
    views.inFront(!el.hidden);
    // The zoom is the schematic's: on another screen it would be a number about nothing in sight.
    attr(zoom, 'hidden', el.hidden);
  }).observe(el, { attributes: true, attributeFilter: ['hidden'] });

  return {
    el,
    status: [counts, warned, zoom],
    shown: () => {
      if (drawer.at === 'serial') borrowSerial();
      toPage();
      if (editor.marked) arrived.add(editor.marked.part);
      if (arrived.size) view.reveal(arrived);
      arrived = new Set();
    },
    place,
    example,
    escape: () => {
      if (tools.cursor && tools.mode.kind === 'idle') {
        tools.cursor = null;
        view.redraw();
        return;
      }
      if (!tools.cancel()) editor.pick([]);
    },
  };
}

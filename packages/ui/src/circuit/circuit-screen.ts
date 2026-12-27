// The circuit lab: puts its pieces together and gives them their commands, keys and pointer events.
import type { PartDef } from '@anu/contract';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import { buildExample, EXAMPLES, GROUPS, type Example } from '../app/examples.ts';
import type { Files } from '../app/files.ts';
import type { Live } from '../app/live.ts';
import type { Screen } from '../app/screens.ts';
import { attr, h, isTyping } from '../core/dom.ts';
import { rounded, WheelKind } from '../logic/view.ts';
import { CanvasView } from './canvas-view.ts';
import { Inspector } from './inspector.ts';
import { Library } from './library.ts';
import { hint, invitation, legend, pointerNote, sliderPopup } from './over-page.ts';
import { runBar } from './run-bar.ts';
import { Scope } from './scope.ts';
import { TextList } from './text-list.ts';
import { Tools } from './tools.ts';
import { Warnings } from './warnings.ts';

export interface CircuitParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly files: Files;
  readonly commands: Commands;
  readonly parts: readonly PartDef[];
  /** Speaks to people who use a screen reader. */
  say(text: string): void;
}

export interface CircuitScreen extends Screen {
  place(def: PartDef): void;
  example(example: Example): Promise<void>;
}

export function circuitScreen({ editor, live, files, commands, parts, say }: CircuitParts): CircuitScreen {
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
      scope.setTime(x.scope.time, x.scope.trigger ? { channel: x.scope.trigger, level: x.scope.level ?? 0, slope: 'rise' } : null);
      scope.setVolts(x.scope.volts);
    }
    view.fit();
    toPage();
    say(`Example ${x.name} is ready. Switch the power on.`);
  };

  commands.addFor(
    'circuit',
    { id: 'power', name: 'Power on or off', group: 'Power', keys: ['P'], words: ['run', 'start', 'stop', 'switch', 'simulate'], icon: 'power', run: () => live.setPower(!live.on), isOn: () => live.on },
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
    { id: 'find-part', name: 'Search the parts list', group: 'Circuit', keys: ['/'], run: () => library.focus() },
    ...EXAMPLES.map((x) => ({ id: `example-${x.id}`, name: `Example: ${x.name}`, group: 'File' as const, words: ['open', 'learn'], run: () => void example(x) })),
  );

  const library = new Library(parts, {
    choose: place,
    dragStart: (def) => tools.startPlacing(def),
    drag: (e) => (overPage(e) ? tools.move(e) : tools.leave()),
    dragEnd: (e) => (e && overPage(e) ? tools.dropPlaced() : void tools.cancel()),
  });
  const inspector = new Inspector(editor, live, commands);
  const scope = new Scope(editor, live, tools, commands);
  const warnings = new Warnings(editor, live);
  const list = new TextList(editor, live);
  const showList = (open: boolean): void => {
    list.show(open);
    if (!open) toPage();
    commands.refreshed.emit();
  };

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
    invitation(editor, tools, GROUPS, EXAMPLES, (x) => void example(x)),
    list.el,
    help,
  );
  const tool = (id: string, bare = false): HTMLElement => commands.button(id, { bare });
  const toolbar = h(
    'div',
    { class: 'tool-row' },
    runBar(live, commands),
    h('div', { class: 'tools', role: 'group', 'aria-label': 'Drawing tools' }, tool('pointer', true), tool('wire'), tool('turn', true), tool('mirror', true), tool('delete', true)),
    h('div', { class: 'tools', role: 'group', 'aria-label': 'View' }, tool('zoom-out', true), tool('zoom-in', true), tool('fit', true), tool('text-list', true)),
  );
  const el = h('main', { class: 'circuit' }, toolbar, library.el, pageArea, inspector.el, h('div', { class: 'bottom' }, scope.el, warnings.el));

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
    attr(surface, 'aria-label', p.size ? `Circuit with ${p.size} ${p.size === 1 ? 'part' : 'parts'} and ${wires.size} ${wires.size === 1 ? 'wire' : 'wires'}` : 'Circuit, empty page');
  };
  editor.changed.on(describe);
  describe();

  // A part that came while another screen was in front (a board that Run added, an undo) is brought into sight on the way back.
  let arrived = new Set<string>();
  editor.changed.on((changes) => {
    if (el.hidden) for (const c of changes) if (c.table === 'parts' && !c.before) arrived.add(c.id);
  });

  return {
    el,
    shown: () => {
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

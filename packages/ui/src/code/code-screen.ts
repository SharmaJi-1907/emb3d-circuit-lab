// The code lab: the sketch in an editor, Build and Run for the virtual board in the circuit, Upload for a real one,
// what came of it on the right, and the serial monitor below.
import type { BoardId, BoardProgram, BuildIssue, BuildResult, CodeEvent, CodeTools, DebugInfo, Pack, Part, PartDef, Port, SourceLine } from '@anu/contract';
import { LANGUAGES, languageOf, MAIN_SKETCH, mainOf, pythonHint, starterProgram, type Change, type Command, type LanguageId } from '@anu/document';
import type { Commands } from '../app/commands.ts';
import { ask, askText } from '../app/dialogs.ts';
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import type { Program } from '../app/run.ts';
import type { Screen } from '../app/screens.ts';
import { attr, h, setText } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { Signal } from '../core/signal.ts';
import { runningAt, stopFor } from '../logic/debug.ts';
import { sceneOf, symbolBox } from '../logic/scene.ts';
import { sizeText } from '../logic/values.ts';
import { joinBoxes } from '../logic/view.ts';
import { isOurs, pinNames, PINS_FILE, pinsHeader, type PinName } from '../logic/pins.ts';
import { fileOrder, starterFor } from '../logic/sketch.ts';
import { boardChoices, boardParts, buildIdOf, runsInside, type BoardChoice } from './boards.ts';
import { Builder } from './builder.ts';
import type { CodeEditor } from './code-mirror.ts';
import { DebugPanel } from './debug-panel.ts';
import { showFirmware } from './firmware.ts';
import { askLanguage } from './new-program.ts';
import { showPacks, type PacksTab } from './packs.ts';
import { Results, TOOLS_SIZE } from './results.ts';
import { SerialMonitor } from './serial-monitor.ts';

export interface CodeParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly commands: Commands;
  readonly code: CodeTools;
  readonly parts: readonly PartDef[];
  /** The project's name, for the program on the board. */
  name(): string;
  /** Speaks to people who use a screen reader. */
  say(text: string): void;
  /** A short message that everybody sees. */
  flash(text: string): void;
  showCircuit(): void;
  /** What the last build found, for the other screens. Null: nothing was built yet, or another project was opened. */
  built(issues: readonly BuildIssue[] | null): void;
}

const BOARD_KEY = 'anu:board';
/** Typing that pauses for this long starts a new undo step of the project. */
const NEW_STEP_AFTER = 2000;
/** The light counts as on above this brightness. */
const LIT = 0.3;
const EVERY = 150;

/** An error of a Python program as a mistake of the code. */
const pythonIssue = (text: string, at: { readonly file: string; readonly line: number } | null): BuildIssue => {
  const hint = pythonHint(text);
  return { level: 'error', file: at?.file ?? null, line: at?.line ?? 0, column: 1, text, ...(hint === undefined ? {} : { hint }) };
};

function storedBoard(): string | null {
  try {
    return localStorage.getItem(BOARD_KEY);
  } catch {
    return null;
  }
}

type Started = Awaited<ReturnType<Program['run']>>;

export interface CodeScreen extends Screen {
  /** The program of the project, for a Run button anywhere: this screen does not have to be the one that is shown. */
  readonly program: Program;
  /** The serial monitor. Another screen may show it too: it comes back when this screen is opened. */
  readonly serial: HTMLElement;
}

export function codeScreen({ editor, live, commands, code, parts, name, say, flash, showCircuit, built }: CodeParts): CodeScreen {
  const events = new Signal<CodeEvent>();
  let packs: readonly Pack[] = [];
  let choices: BoardChoice[] = boardChoices(parts, packs);
  let board: BoardId = storedBoard() ?? choices[0]?.id ?? 'arduino:avr:uno';
  let ports: readonly Port[] = [];
  // This screen is made when it is first opened, and by then the project may hold a program in another language.
  let current: string = mainOf(editor.sketch.keys()) ?? MAIN_SKETCH;
  let cm: CodeEditor | null = null;
  let marked: readonly BuildIssue[] | null = null;
  let programTrouble: string | null = null;
  /** The program that is being debugged: on which board, what the build told about it, and the code it was built from. */
  let session: { readonly part: string; readonly info: DebugInfo; readonly sketch: Readonly<Record<string, string>> } | null = null;
  /** The stop that the editor shows the line of. */
  let stoodAt: unknown = null;
  let stoodOld = false;
  let notPaused = false;

  // The code

  /** The files as the editor shows them. A project without code starts with a sketch that blinks; it becomes the project's own with the first change. */
  const names = (): string[] => (editor.sketch.size ? fileOrder(editor.sketch) : [MAIN_SKETCH]);
  const starter = (): string => starterProgram('arduino', board);
  const textOf = (file: string): string => editor.sketch.get(file) ?? (editor.sketch.size === 0 && file === MAIN_SKETCH ? starter() : '');
  const mainFile = (): string => mainOf(editor.sketch.keys()) ?? MAIN_SKETCH;
  const language = (): LanguageId => languageOf(editor.sketch.keys())?.id ?? 'arduino';
  const inPython = (): boolean => language() === 'python';
  let source: { readonly from: unknown; readonly board: BoardId; readonly sketch: Readonly<Record<string, string>> } | null = null;
  const sketchNow = (): Readonly<Record<string, string>> => {
    // A project without code shows the first program for the chosen board, so that one changes with the board.
    if (source?.from !== editor.sketch || (editor.sketch.size === 0 && source.board !== board)) source = { from: editor.sketch, board, sketch: Object.fromEntries(names().map((file) => [file, textOf(file)])) };
    return source.sketch;
  };
  const builder = new Builder(code, () => ({ sketch: sketchNow(), board }));

  let burst = 0;
  let typedAt = 0;
  let typedIn = '';
  /** The user typed. Typing without a long pause is one undo step of the project; the editor has its own finer steps. */
  const write = (file: string, text: string): void => {
    const now = performance.now();
    if (file !== typedIn || now - typedAt > NEW_STEP_AFTER) burst++;
    [typedIn, typedAt] = [file, now];
    const command: Command = editor.sketch.has(file) ? { do: 'set-file', name: file, text } : { do: 'add-file', name: file, text };
    // Refused, for a file that is too big: the editor goes back to what the project holds, once it has finished its own change.
    if (!editor.run(`Change ${file}`, command, `code ${burst}`)) queueMicrotask(() => cm?.setText(file, textOf(file)));
  };

  const tabs = h('div', { class: 'file-tabs', role: 'tablist', 'aria-label': 'Code files' });
  const showTabs = (): void => {
    tabs.replaceChildren(
      ...names().map((file) =>
        h('button', { type: 'button', class: 'file-tab', role: 'tab', id: `file-${file}`, 'data-file': file, 'aria-selected': String(file === current), 'aria-controls': 'code-editor', tabindex: file === current ? 0 : -1, onclick: () => show(file) }, file),
      ),
    );
  };
  tabs.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const all = names();
    show(all[(all.indexOf(current) + step + all.length) % all.length]!);
    tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
    e.preventDefault();
  });

  const show = (file: string): void => {
    current = names().includes(file) ? file : mainFile();
    showTabs();
    attr(host, 'aria-labelledby', `file-${current}`);
    if (cm && cm.file !== current) cm.open(current, textOf(current));
    commands.refreshed.emit();
  };

  /** The project's code changed: by typing, by undo, or by a file that came or went. */
  const follow = (changes: readonly Change[]): void => {
    const files = changes.flatMap((c) => (c.table === 'sketch' ? [c] : []));
    if (!files.length) return;
    const gone = files.filter((c) => c.after === undefined);
    const came = files.filter((c) => c.before === undefined);
    const [from, to] = [gone[0], came[0]];
    if (gone.length === 1 && came.length === 1 && from && to && from.before === to.after) {
      // A new name: the editor keeps its place and its own undo steps.
      cm?.rename(from.id, to.id);
      if (current === from.id) current = to.id;
    } else for (const c of gone) cm?.forget(c.id);
    for (const c of files) if (c.after !== undefined) cm?.setText(c.id, c.after);
    if (gone.length || came.length) show(current);
  };

  const addFile = async (): Promise<void> => {
    const file = await (inPython() ? askText('New code file', 'Its name, ending in .py', 'helper.py', 'Add') : askText('New code file', 'Its name, ending in .h, .cpp, .c, .S or .ino', 'helper.h', 'Add'));
    if (!file) return;
    const first: Command[] = editor.sketch.size ? [] : [{ do: 'add-file', name: MAIN_SKETCH, text: starter() }];
    if (editor.run(`Add ${file}`, [...first, { do: 'add-file', name: file, text: starterFor(file) }])) show(file);
    cm?.focus();
  };
  const renameFile = async (): Promise<void> => {
    const old = current;
    const to = await askText(`Rename ${old}`, 'Its new name', old, 'Rename');
    if (to && to !== old) editor.run(`Rename ${old}`, { do: 'rename-file', name: old, to });
    cm?.focus();
  };
  const deleteFile = (): void => {
    const file = current;
    if (editor.run(`Delete ${file}`, { do: 'delete-file', name: file })) flash(`${file} was deleted. Undo brings it back.`);
  };

  /** A new program in a language the user picks. It takes the place of the code there is, in one step that undo takes back. */
  const newProgram = async (): Promise<void> => {
    const picked = await askLanguage({ board: { id: board, name: choice()?.name ?? board }, now: language(), files: editor.sketch.size });
    if (!picked) return;
    const { main, name: called } = LANGUAGES.find((l) => l.id === picked)!;
    // The main file goes last and comes first.
    const old = names().reverse().filter((file) => editor.sketch.has(file));
    const done = editor.run(`New program in ${called}`, [...old.map((file): Command => ({ do: 'delete-file', name: file })), { do: 'add-file', name: main, text: starterProgram(picked, board) }]);
    if (!done) return;
    builder.forget();
    // A file of the same name is not the same file: nothing of the old one is kept.
    cm?.forget(main);
    show(main);
    cm?.focus();
    flash(`A new program in ${called}.${old.length ? ' Undo brings the old code back.' : ''}`);
  };

  // The pin names from the circuit

  const pinsNow = (): { readonly names: readonly PinName[]; readonly text: string } | null => {
    const part = boardPart() ?? boardParts(editor.circuit)[0];
    if (!part) return null;
    const list = pinNames(editor.circuit, editor.defOf, live.nets, part);
    return { names: list, text: pinsHeader(list, part.label) };
  };
  const writePins = (): void => {
    const pins = pinsNow();
    if (!pins) return flash('The circuit has no board yet. Put an Arduino on it first.');
    const before = editor.sketch.get(PINS_FILE);
    if (before !== undefined && !isOurs(before)) return flash(`You wrote a ${PINS_FILE} of your own, so Anu leaves it alone. Rename it to have one from the circuit.`);
    if (before !== pins.text) {
      const first: Command[] = editor.sketch.size ? [] : [{ do: 'add-file', name: MAIN_SKETCH, text: starter() }];
      if (!editor.run(`Write ${PINS_FILE}`, [...first, { do: before === undefined ? 'add-file' : 'set-file', name: PINS_FILE, text: pins.text }])) return;
    }
    show(PINS_FILE);
    const count = pins.names.length;
    flash(count ? `${PINS_FILE} has ${count === 1 ? 'one pin name' : `${count} pin names`} from the circuit. Its second line says how to use ${count === 1 ? 'it' : 'them'}.` : `Nothing is joined to a pin of the board yet, so ${PINS_FILE} has no names.`);
  };
  /** Before a build: the names follow the circuit, in a file that Anu wrote. */
  const freshPins = (): void => {
    const before = editor.sketch.get(PINS_FILE);
    if (before === undefined || !isOurs(before) || editor.readOnly) return;
    const pins = pinsNow();
    if (pins && pins.text !== before) editor.run(`Write ${PINS_FILE}`, { do: 'set-file', name: PINS_FILE, text: pins.text });
  };

  // The board

  const boardSelect = h('select', { class: 'field', id: 'code-board', onchange: () => chooseBoard(boardSelect.value) });
  const choice = (): BoardChoice | undefined => choices.find((c) => c.id === board);
  /** The board in the circuit that the code is for. */
  const boardPart = (): Part | undefined => boardParts(editor.circuit).find((p) => buildIdOf(p) === board);
  /** The board that has a program now. */
  const programmed = (): Part | undefined => boardParts(editor.circuit).find((p) => live.programOn(p.id) !== undefined);
  const showBoards = (): void => {
    choices = boardChoices(parts, packs);
    const inCircuit = new Set(boardParts(editor.circuit).map(buildIdOf));
    const option = (c: BoardChoice): HTMLElement => h('option', { value: c.id }, `${c.name}${inCircuit.has(c.id) ? ' (in the circuit)' : ''}`);
    // A board that is no longer offered stays chosen, under its own name, until the user picks another.
    const list = choices.some((c) => c.id === board) ? choices : [...choices, { id: board, name: board }];
    boardSelect.replaceChildren(
      h('optgroup', { label: 'Run in Anu, or as a real board' }, ...list.filter((c) => c.part).map(option)),
      h('optgroup', { label: 'Real boards only' }, ...list.filter((c) => !c.part).map(option)),
    );
    boardSelect.value = board;
  };
  const chooseBoard = (id: BoardId): void => {
    board = id;
    try {
      localStorage.setItem(BOARD_KEY, id);
    } catch {
      // Storage can be switched off. Then the choice lasts until the window closes.
    }
    showBoards();
    if (!editor.sketch.size) cm?.setText(MAIN_SKETCH, starter());
    refresh();
  };
  let boardsSeen = '';
  /** A board put into the circuit is the board the code is for, unless the chosen one is there too. */
  const followCircuit = (): void => {
    const ids = boardParts(editor.circuit).flatMap((p) => buildIdOf(p) ?? []);
    if (ids.join() === boardsSeen) return;
    boardsSeen = ids.join();
    if (ids[0] !== undefined && !ids.includes(board)) board = ids[0];
    showBoards();
    monitor.refresh();
  };
  const loadPacks = async (): Promise<void> => {
    packs = await code.packs().catch(() => packs);
    showBoards();
  };

  /** Puts a board beside the circuit. Answers with it, or undefined when it could not be added. */
  const addBoard = (type: string): Part | undefined => {
    const def = editor.defOf(type);
    if (!def) return undefined;
    const box = joinBoxes(sceneOf(editor.circuit, editor.defOf).parts.map((p) => p.box));
    const own = symbolBox(def);
    const at = box ? { x: Math.ceil(box.right + 4 - own.left), y: Math.round((box.top + box.bottom) / 2) } : { x: 0, y: 0 };
    const id = editor.run(`Add ${def.name}`, { do: 'add-part', type, at })?.find((c) => c.table === 'parts')?.id;
    if (id === undefined) return undefined;
    // Picked, so that it is the first thing seen on the Circuit screen.
    editor.pick([id]);
    return editor.circuit.parts.get(id);
  };

  // Build, run, upload

  const build = (): ReturnType<Builder['build']> => {
    freshPins();
    return builder.build();
  };
  const no = (text: string): Started => ({ ok: false, text });
  /** Why there is no program, in one sentence, and the way to put it right. */
  const notBuilt = async (result: Extract<BuildResult, { ok: false }>, { name: called }: BoardChoice): Promise<Started> => {
    const see = (text: string, label: string, then: () => void = () => {}): Started => ({ ok: false, text, label, show: () => (commands.run('go-code'), then()) });
    switch (result.reason) {
      case 'no-tools':
        return see(`The build tools are not on this computer yet (${TOOLS_SIZE}).`, 'Get the tools', () => void getTools());
      case 'no-pack': {
        await loadPacks();
        const size = packs.find((p) => p.boards.some((b) => b.id === board))?.download;
        return see(`The board pack for ${called} is not on this computer yet${size ? ` (${sizeText(size)})` : ''}.`, 'Show the pack', () => openPacks());
      }
      case 'stopped':
        return no('');
      default: {
        const first = result.issues.find((i) => i.level === 'error');
        if (first?.file != null && first.line > 0) return see(`The program has a mistake in ${first.file}, line ${first.line}.`, 'Show the mistake', () => jump(first));
        return see('The program could not be built.', 'Show why');
      }
    }
  };
  /** Builds the code if that is needed, and starts it on the board in the circuit. `debug`: so that it stops at the lines the user marked. */
  const run = async (debug = false): Promise<Started> => {
    const chosen = choice();
    const python = inPython();
    if (!chosen?.part) return no(`${chosen?.name ?? 'This board'} cannot run inside Anu. ${python ? 'Press Run on the board to start the program on a real one' : 'Use Upload to put the program on the real board'}.`);
    let part = boardPart();
    if (!runsInside(chosen.part, language())) {
      // The rest of the circuit works without the program.
      if (part) live.setPower(true);
      return no(python ? `${chosen.name} is too small for MicroPython. Choose a Raspberry Pi Pico or an ESP32.` : `Inside Anu, ${chosen.name} runs only MicroPython. Use Upload to put this program on the real board.`);
    }
    if (!part) {
      const answer = await ask(`The circuit has no ${chosen.name}`, 'Run puts your program on a board in the circuit. Do you want to add one now?', [
        { id: 'no', label: 'Cancel' },
        { id: 'add', label: 'Add it and run', look: 'main' },
      ]);
      part = answer === 'add' ? addBoard(chosen.part) : undefined;
      if (!part) return no('');
    }
    if (python) {
      const sketch = sketchNow();
      builder.startPython();
      start(part, { kind: 'python', files: names().filter((file) => file.endsWith('.py')).map((file) => ({ name: file, text: sketch[file] ?? '' })) });
      if (debug) flash('Python programs cannot be stopped line by line yet, so the program runs without stops.');
      say(`The program is starting on ${part.label}.`);
      return { ok: true };
    }
    freshPins();
    const result = (debug ? null : builder.ready) ?? (await builder.build(debug));
    if (!result.ok) return notBuilt(result, chosen);
    // The board may have been deleted while it was built.
    if (!editor.circuit.parts.has(part.id)) return no('The board is no longer in the circuit.');
    const program = result.hex ?? (result.uf2 ? ({ kind: 'uf2', bytes: result.uf2 } as const) : null);
    if (program === null) return no(`${chosen.name} cannot run inside Anu. Use Upload to put the program on the real board.`);
    start(part, program, result.debug);
    if (debug && !session) flash(`${chosen.name} cannot be stopped line by line yet, so the program runs without stops.`);
    say(session ? `Built. The program is running on ${part.label} and stops at the lines you marked.` : `Built. The program is running on ${part.label}.`);
    return { ok: true };
  };
  /** Run and Debug on this screen, where the Result panel tells the rest of a build that failed. */
  const runHere = async (debug = false): Promise<void> => {
    const started = await run(debug);
    if (started.ok || !started.text) return;
    if (started.show) say('The build found problems. They are listed under Result.');
    else flash(started.text);
  };
  /** Puts a program on a board in the circuit and gives it power. Only one board runs the project's program. */
  const start = ({ id }: Part, program: string | BoardProgram, debug?: DebugInfo): void => {
    programTrouble = null;
    for (const other of boardParts(editor.circuit)) if (other.id !== id) live.setProgram(other.id, null);
    session = debug ? { part: id, info: debug, sketch: sketchNow() } : null;
    [stoodAt, notPaused] = [null, false];
    // The stops first, so that the program cannot run past one before it knows of it.
    if (session) live.setStops(id, (sent = stopsFor(session.info)));
    live.setProgram(id, program, name(), debug);
    live.setPower(true);
    monitor.newProgram();
    refresh();
  };

  /** The place to go to as soon as the editor has loaded. */
  let goLater: BuildIssue | null = null;
  const jump = (issue: BuildIssue): void => {
    if (issue.file === null || !names().includes(issue.file)) return;
    show(issue.file);
    if (cm) cm.goTo(Math.max(1, issue.line), issue.column);
    else goLater = issue;
  };

  // Stopping and stepping

  /** The program that is being debugged, while it is on its board and the power is on. */
  const debugging = (): typeof session => (session && live.on && live.debugOn(session.part) === session.info ? session : null);
  const stale = (of: NonNullable<typeof session>): boolean => {
    const now = sketchNow();
    return of.sketch !== now && (Object.keys(now).length !== Object.keys(of.sketch).length || Object.keys(now).some((file) => now[file] !== of.sketch[file]));
  };
  let moving = false;
  let sent: readonly SourceLine[] = [];
  /**
   * The lines the program stops at, from the marks in the editor. A mark on a line without code of its own (an empty
   * one, a comment) moves down to the next line that has some, where the program would stop anyway.
   */
  const stopsFor = (info: DebugInfo): SourceLine[] => {
    const marks = cm?.stops() ?? [];
    const lines: SourceLine[] = [];
    moving = true;
    for (const file of new Set(marks.map((mark) => mark.file))) {
      const wanted = marks.filter((mark) => mark.file === file).map((mark) => mark.line);
      const real = wanted.map((line) => stopFor(info, file, line));
      const kept = [...new Set(real.filter((line) => line !== null))];
      if (kept.join() !== wanted.join()) {
        cm?.setStops(file, kept);
        const at = real.findIndex((line, i) => line !== wanted[i]);
        flash(real[at] === null ? `There is no code to stop at on line ${wanted[at]} of ${file} or below it, so that stop is gone.` : `Line ${wanted[at]} of ${file} has no code of its own. The stop is on line ${real[at]} now.`);
      }
      lines.push(...kept.map((line) => ({ file: info.files.indexOf(file), line })));
    }
    moving = false;
    return lines;
  };
  /** The marks in the editor changed. */
  const followStops = (): void => {
    if (moving) return;
    const now = debugging();
    // Lines of code that changed since the build are not the lines of the program any more: the marks wait for the next Debug.
    if (now && !stale(now)) live.setStops(now.part, (sent = stopsFor(now.info)));
    showDebug();
  };
  const toggleStop = (): void => {
    const done = cm?.toggleStop();
    if (done) say(done.on ? `Stop set on line ${done.line}.` : `Stop taken off line ${done.line}.`);
  };
  const step = (act: 'go' | 'next' | 'into' | 'out' | 'pause'): void => {
    const now = debugging();
    if (!now) return;
    notPaused = false;
    live.debug(now.part, act);
  };
  const halted = (): boolean => {
    const now = debugging();
    return now !== null && live.halted?.part === now.part;
  };

  const portSelect = h('select', { class: 'field', id: 'code-port' });
  const showPorts = (list: readonly Port[]): void => {
    const before = portSelect.value;
    ports = list;
    portSelect.replaceChildren(...(list.length ? list.map((p) => h('option', { value: p.id }, p.name)) : [h('option', { value: '' }, 'No board found')]));
    if (list.some((p) => p.id === before)) portSelect.value = before;
    monitor.setPorts(list);
    commands.refreshed.emit();
  };
  const loadPorts = async (): Promise<void> => showPorts(await code.ports().catch(() => ports));
  /** Sends the Python files to the real board: to stay there, or only to try them. The port stays open and is listened to. */
  const sendPython = async (keep: boolean): Promise<void> => {
    const port = portSelect.value;
    if (!port) return;
    await monitor.release(port);
    monitor.follow(port);
    const arrived = await builder.sendPython(port, keep);
    if (!arrived) monitor.leave();
    say(arrived ? 'The program is on the real board.' : 'The program is not on the board. The reason is listed under Result.');
  };
  const upload = async (): Promise<void> => {
    const port = portSelect.value;
    if (!port) return;
    if (inPython()) return sendPython(true);
    freshPins();
    const again = await monitor.release(port);
    const arrived = await builder.upload(port);
    again();
    say(arrived ? 'The program is on the real board.' : 'The program is not on the board. The reason is listed under Result.');
  };
  const getTools = async (): Promise<void> => {
    const answer = await ask('Get the build tools?', `Anu builds code with arduino-cli, a free program from Arduino. It is downloaded once, ${TOOLS_SIZE}, and needs the internet for that.`, [
      { id: 'no', label: 'Cancel' },
      { id: 'yes', label: 'Download', look: 'main' },
    ]);
    if (answer === 'yes' && (await builder.getTools())) void build();
  };
  const openPacks = (tab: PacksTab = 'packs'): void => showPacks({ code, events, changed: () => void loadPacks() }, tab);

  const openFirmware = (): Promise<void> =>
    showFirmware({
      code,
      events,
      board,
      port: portSelect.value,
      letGo: async (port) => {
        await monitor.release(port);
        monitor.leave();
      },
    });

  const idle = (): boolean => builder.work === null;
  commands.addFor(
    'code',
    // Before Run: while a program is stopped, F5 goes on with it.
    { id: 'debug-go', name: 'Go on', group: 'Code', keys: ['F5'], words: ['continue', 'resume', 'debug'], run: () => step('go'), ready: halted },
    { id: 'build', name: 'Build', group: 'Code', keys: ['Ctrl+B'], words: ['compile', 'check', 'verify'], icon: 'build', run: () => void build(), ready: () => idle() && !inPython() },
    { id: 'run', name: 'Run on the virtual board', group: 'Code', keys: ['F5'], words: ['start', 'simulate', 'play'], icon: 'play', run: () => void runHere(), ready: idle },
    { id: 'debug', name: 'Debug: run, and stop at the lines you marked', group: 'Code', keys: ['Ctrl+F5'], words: ['breakpoint', 'step', 'variables', 'inspect', 'watch'], icon: 'debug', run: () => void runHere(true), ready: idle },
    { id: 'stop', name: 'Stop the virtual board', group: 'Code', keys: ['Shift+F5'], words: ['power', 'off', 'halt'], icon: 'stop', run: () => live.setPower(false), ready: () => live.on },
    { id: 'stop-toggle', name: 'Stop at this line: on or off', group: 'Code', keys: ['F9'], words: ['breakpoint', 'mark', 'debug'], run: toggleStop, ready: () => cm !== null },
    { id: 'stops-clear', name: 'Remove all stops', group: 'Code', words: ['breakpoint', 'clear', 'debug'], run: () => new Set(cm?.stops().map((mark) => mark.file)).forEach((file) => cm?.setStops(file, [])), ready: () => (cm?.stops().length ?? 0) > 0 },
    { id: 'debug-next', name: 'Next line', group: 'Code', keys: ['F10'], words: ['step', 'over', 'debug'], run: () => step('next'), ready: halted },
    { id: 'debug-into', name: 'Into the function on this line', group: 'Code', keys: ['F11'], words: ['step', 'in', 'debug'], run: () => step('into'), ready: halted },
    { id: 'debug-out', name: 'Out of this function', group: 'Code', keys: ['Shift+F11'], words: ['step', 'return', 'finish', 'debug'], run: () => step('out'), ready: halted },
    { id: 'debug-pause', name: 'Pause the program, and show where it is', group: 'Code', words: ['break', 'halt', 'where', 'debug'], run: () => step('pause'), ready: () => debugging() !== null && !halted() },
    { id: 'stop-build', name: 'Stop building', group: 'Code', icon: 'stop', run: () => builder.stop(), ready: () => builder.work === 'build' || builder.work === 'tools' },
    { id: 'upload', name: 'Upload to the real board', group: 'Code', keys: ['Ctrl+U'], words: ['flash', 'send', 'program'], icon: 'upload', run: () => void upload(), ready: () => idle() && ports.length > 0 },
    { id: 'python-run', name: 'Run on the real board, without keeping it there', group: 'Code', words: ['micropython', 'try', 'repl'], icon: 'play', run: () => void sendPython(false), ready: () => inPython() && idle() && ports.length > 0 },
    { id: 'python-stop', name: 'Stop the program on the real board', group: 'Code', words: ['micropython', 'interrupt', 'ctrl-c'], icon: 'stop', run: () => void code.stopPython().then((o) => o.ok || flash(o.text)), ready: () => inPython() && ports.length > 0 },
    { id: 'firmware', name: 'Put MicroPython on a real board', group: 'Code', words: ['firmware', 'flash', 'install', 'python', 'uf2'], icon: 'cube', run: () => void openFirmware(), ready: idle },
    { id: 'program-new', name: 'New program in another language', group: 'Code', words: ['language', 'python', 'micropython', 'assembly', 'c', 'rust', 'template'], icon: 'code', run: () => void newProgram(), ready: () => !editor.readOnly },
    { id: 'doctor', name: 'Check the connection', group: 'Code', words: ['doctor', 'port', 'cable', 'driver', 'help'], icon: 'help', run: () => void builder.examine(portSelect.value || null), ready: idle },
    { id: 'packs', name: 'Board packs and libraries', group: 'Code', words: ['install', 'manager', 'esp32', 'library'], icon: 'packs', run: () => openPacks() },
    { id: 'file-new', name: 'New code file', group: 'Code', words: ['add', 'tab', 'header'], icon: 'plus', run: () => void addFile(), ready: () => !editor.readOnly },
    { id: 'file-pins', name: 'Pin names from the circuit', group: 'Code', words: ['pins.h', 'define', 'names', 'header'], icon: 'board', run: () => writePins(), ready: () => !editor.readOnly && !['python', 'asm'].includes(language()) && boardParts(editor.circuit).length > 0 },
    { id: 'file-rename', name: 'Rename this code file', group: 'Code', icon: 'pencil', run: () => void renameFile(), ready: () => !editor.readOnly && current !== mainFile() },
    { id: 'file-delete', name: 'Delete this code file', group: 'Code', icon: 'bin', run: () => deleteFile(), ready: () => !editor.readOnly && current !== mainFile() },
  );

  // The page

  const host = h('div', { class: 'code-editor', id: 'code-editor', role: 'tabpanel', 'data-typing': true });
  const loading = h('p', { class: 'soft code-loading', role: 'status' }, 'Loading the editor…');
  const monitor = new SerialMonitor({
    code,
    virtual: () => {
      const part = programmed() ?? boardPart();
      return part ? { id: part.id, label: part.label } : null;
    },
    type: (part, text) => live.type(part, text),
    say,
    python: inPython,
  });
  const results = new Results(
    {
      builder,
      running: () => {
        const part = programmed();
        return part ? { label: part.label, power: live.on, fed: !live.frame?.warnings.some((w) => w.code === 'no-power' && w.parts.includes(part.id)), lit: live.glow(part.id) > LIT, light: part.type.startsWith('arduino-') ? 'L light' : 'own light', state: live.programState(part.id) } : null;
      },
      python: inPython,
      trouble: () => programTrouble,
      jump,
      getTools: () => void getTools(),
      showPacks: () => openPacks(),
      showCircuit,
    },
    commands.button('stop-build', { label: 'Stop', class: 'button small' }),
  );
  const debugPanel = new DebugPanel({
    commands,
    jump: (file, line) => {
      if (!names().includes(file)) return;
      show(file);
      cm?.goTo(line, 1);
    },
  });
  /** Shows where the program stands: in the panel, and as a mark beside its line. */
  const showDebug = (): void => {
    const now = debugging();
    const stop = now && live.halted?.part === now.part ? live.halted.at : null;
    const running = now && stop ? runningAt(now.info, stop, sent) : [];
    const old = now !== null && stale(now);
    const user = old ? undefined : running.find((r) => r.file !== null);
    // Code that has changed has other lines than the program: the mark waits until they are the same again.
    if (stop !== stoodAt || old !== stoodOld) {
      if (stop !== stoodAt && user?.file != null && names().includes(user.file)) show(user.file);
      [stoodAt, stoodOld] = [stop, old];
      cm?.standAt(user && user.file === current ? user.line : null);
    }
    debugPanel.show(now && { info: now.info, stop, running, circuitPaused: live.paused && !stop, stale: old, notPaused, stops: cm?.stops() ?? [] });
    attr(results.el, 'hidden', now !== null);
  };
  const refresh = (): void => {
    showLanguage();
    soon(results.update);
    showDebug();
    commands.refreshed.emit();
  };

  const file = (id: string): HTMLElement => commands.button(id, { bare: true, class: 'tool' });
  const languageButton = commands.button('program-new', { label: '', class: 'tool language-now' });
  // Only Python can be tried on a board without being kept there, and only it needs something on the board first.
  const forPython = [commands.button('python-run', { label: 'Run on the board' }), commands.button('python-stop', { label: 'Stop it' }), commands.button('firmware', { label: 'MicroPython…' })];
  const showLanguage = (): void => {
    const called = LANGUAGES.find((l) => l.id === language())!.name;
    setText(languageButton.querySelector('span')!, called);
    attr(languageButton, 'aria-label', `Language: ${called}. New program in another language`);
    for (const button of forPython) attr(button, 'hidden', !inPython());
    attr(debugButton, 'hidden', inPython());
  };
  const debugButton = commands.button('debug', { label: 'Debug', class: 'big' });
  const el = h(
    'main',
    { class: 'code' },
    h(
      'div',
      { class: 'code-tools' },
      h('label', { class: 'inline', for: 'code-board' }, 'Board', boardSelect),
      languageButton,
      h('div', { class: 'tools', role: 'group', 'aria-label': 'Build and run' }, commands.button('build', { class: 'big' }), commands.button('run', { label: 'Run', class: 'big main' }), debugButton, commands.button('stop', { label: 'Stop', class: 'big' })),
      h('span', { class: 'gap' }),
      h('div', { class: 'tools real', role: 'group', 'aria-label': 'Real board' }, h('label', { class: 'inline', for: 'code-port' }, 'Real board', portSelect), ...forPython, commands.button('upload', { label: 'Upload' }), commands.button('doctor', { label: 'Check' })),
      h('div', { class: 'tools', role: 'group', 'aria-label': 'Packs and libraries' }, commands.button('packs', { label: 'Packs and libraries' })),
    ),
    h('div', { class: 'code-main' }, h('div', { class: 'file-row' }, tabs, h('div', { class: 'tools', role: 'group', 'aria-label': 'Code files' }, commands.button('file-pins', { label: 'Pin names' }), file('file-new'), file('file-rename'), file('file-delete'))), host, loading),
    results.el,
    debugPanel.el,
    monitor.el,
  );

  // What happens elsewhere

  code.listen((event) => events.emit(event));
  events.on((event) => {
    builder.hear(event);
    monitor.hear(event);
    if (event.type === 'ports') showPorts(event.ports);
    else if (event.type === 'python-ended') builder.endPython(event.issues);
  });
  builder.changed.on(() => {
    built(builder.result?.issues ?? null);
    const issues = builder.result?.issues ?? [];
    if (issues !== marked) cm?.mark((marked = issues));
    refresh();
  });
  editor.changed.on((changes) => {
    follow(changes);
    followCircuit();
    refresh();
  });
  editor.replaced.on(() => {
    cm?.clear();
    builder.forget();
    built(null);
    programTrouble = null;
    session = null;
    current = mainFile();
    show(current);
    monitor.refresh();
  });
  live.printed.on(({ part, text }) => monitor.printed(part, text));
  /** On this screen it can be read under Result. On another one a message has to say it. */
  const tell = (text: string): void => (commands.screen === 'code' ? say : flash)(text);
  live.programFailed.on(({ text }) => {
    programTrouble = text;
    tell(programTrouble);
    refresh();
  });
  live.programError.on(({ text, at }) => {
    if (inPython()) builder.endPython([pythonIssue(text, at)]);
    tell(`${at ? `${at.file}, line ${at.line}: ` : ''}${text}`);
  });
  live.stateChanged.on(() => {
    monitor.refresh();
    refresh();
  });
  live.debugChanged.on(() => {
    notPaused = false;
    refresh();
  });
  live.notPaused.on(() => {
    notPaused = true;
    refresh();
  });
  let lightShown = 0;
  live.changed.on(() => {
    // The light blinks; the words about it follow no faster than they can be read.
    if (el.hidden || performance.now() - lightShown < EVERY) return;
    lightShown = performance.now();
    soon(results.update);
  });

  void import('./code-mirror.ts').then(
    ({ codeEditor }) => {
      cm = codeEditor(host, { change: write, readOnly: () => editor.readOnly, stopsChanged: followStops });
      loading.remove();
      cm.open(current, textOf(current));
      if (marked) cm.mark(marked);
      if (goLater) jump(goLater);
      if (!el.hidden && !document.querySelector('dialog[open]')) cm.focus();
    },
    () => setText(loading, 'The editor could not be loaded. Please close Anu and start it again.'),
  );
  show(current);
  followCircuit();
  refresh();

  return {
    el,
    serial: monitor.el,
    program: {
      // On this screen Run is about the program, also when a board for it has to be added first.
      ready: () => commands.screen === 'code' || (boardPart() !== undefined && editor.sketch.size > 0),
      run: () => run().catch(() => no('Something unexpected went wrong. The program was not started.')),
      building: () => builder.work === 'build' || builder.work === 'tools',
      changed: builder.changed,
      stop: () => builder.stop(),
    },
    shown: () => {
      if (monitor.el.parentElement !== el) el.append(monitor.el);
      cm?.focus();
      monitor.refresh();
      void loadPorts();
      void loadPacks();
      refresh();
    },
  };
}

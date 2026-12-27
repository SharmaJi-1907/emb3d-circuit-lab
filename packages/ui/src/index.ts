// Anu's window. The desktop app and the test page both start it here, each with its own `Host`.
import { BOARDS } from '@anu/boards';
import type { BuildIssue, Host } from '@anu/contract';
import type { Change } from '@anu/document';
import { defOf, PARTS } from '@anu/parts';
import { Commands } from './app/commands.ts';
import { Editor } from './app/editor.ts';
import { Files } from './app/files.ts';
import { Live } from './app/live.ts';
import { openPalette } from './app/palette.ts';
import { navigation } from './app/screens.ts';
import { showShortcuts } from './app/shortcuts.ts';
import { Run, type Program } from './app/run.ts';
import { Sound } from './app/sound.ts';
import { setTheme, startTheme, theme, themeChanged } from './app/theme.ts';
import { attr, h, setText } from './core/dom.ts';
import { icon } from './core/icons.ts';
import { circuitScreen, type CircuitScreen } from './circuit/circuit-screen.ts';
import { runButton, runStatus } from './circuit/run-bar.ts';
import { boardsScreen, type BoardsScreen } from './boards/boards-screen.ts';
import { learnScreen } from './learn/learn-screen.ts';
import { startTour } from './learn/tour.ts';
import { codeScreen } from './code/code-screen.ts';
import { askScreen } from './ask/ask-screen.ts';

/** How long a short message stays. Long enough to read it twice. */
const MESSAGE_FOR = 5000;

export function startUi(root: HTMLElement, host: Host): void {
  startTheme();
  const editor = new Editor(defOf);
  const files = new Files(host, editor);
  const live = new Live(host.sim, editor);
  const commands = new Commands();
  const sound = new Sound(live);

  const spoken = h('div', { class: 'unseen', 'aria-live': 'polite', role: 'status' });
  const message = h('div', { class: 'message', hidden: true });
  const say = (text: string): void => {
    // The same words twice would not be read again.
    spoken.textContent = spoken.textContent === text ? `${text}\u00a0` : text;
  };
  let messageTimer: ReturnType<typeof setTimeout> | undefined;
  /** `way`: a button in the message that leads to where the matter can be put right. Such a message stays longer. */
  const flash = (text: string, way?: { label: string; go: () => void }): void => {
    const go = (): void => {
      attr(message, 'hidden', true);
      way?.go();
    };
    message.replaceChildren(h('span', {}, text), way ? h('button', { type: 'button', class: 'button small', 'data-message': 'way', onclick: go }, way.label) : '');
    attr(message, 'hidden', false);
    say(text);
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => attr(message, 'hidden', true), way ? MESSAGE_FOR * 3 : MESSAGE_FOR);
  };
  editor.refused.on((text) => flash(text));
  files.news.on((text) => flash(text));

  let boards: BoardsScreen | undefined;
  let issues: readonly BuildIssue[] | null = null;
  commands.add(
    { id: 'new', name: 'New project', group: 'File', keys: ['Ctrl+N'], words: ['empty', 'fresh'], icon: 'fresh', run: () => void files.fresh() },
    { id: 'open', name: 'Open', group: 'File', keys: ['Ctrl+O'], words: ['project', 'folder'], icon: 'open', run: () => void files.open() },
    { id: 'save', name: 'Save', group: 'File', keys: ['Ctrl+S'], icon: 'save', run: () => void files.save(), ready: () => !editor.readOnly },
    { id: 'save-as', name: 'Save as…', group: 'File', keys: ['Ctrl+Shift+S'], words: ['copy'], run: () => void files.save(true), ready: () => !editor.readOnly },
    { id: 'undo', name: 'Undo', group: 'Edit', keys: ['Ctrl+Z'], icon: 'undo', run: () => step('undo'), ready: () => editor.doc.undoName !== undefined },
    { id: 'redo', name: 'Redo', group: 'Edit', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], icon: 'redo', run: () => step('redo'), ready: () => editor.doc.redoName !== undefined },
    { id: 'theme', name: 'Light or dark colours', group: 'View', words: ['theme', 'night'], icon: 'sun', run: () => setTheme(theme() === 'dark' ? 'light' : 'dark') },
    { id: 'palette', name: 'Find a command or a part', group: 'Help', keys: ['Ctrl+K'], icon: 'search', run: () => palette() },
    { id: 'shortcuts', name: 'Shortcuts', group: 'Help', keys: ['?'], words: ['keys', 'help'], icon: 'help', run: () => showShortcuts(commands) },
    { id: 'sound', name: 'Sound of buzzers and speakers', group: 'View', words: ['mute', 'audio', 'tone', 'loud', 'quiet'], run: () => sound.set(!sound.on), isOn: () => sound.on },
    { id: 'tour', name: 'Take the tour', group: 'Help', words: ['guide', 'start', 'welcome', 'learn'], icon: 'go', run: () => tour() },
  );
  const tour = (): void => startTour((id) => screens.go(id), say);
  /** The serial monitor belongs to the Code screen, which lends it to the drawer of the Design screen. */
  const serial = (): HTMLElement | null => {
    const code = screens.peek('code');
    return code && 'serial' in code && code.serial instanceof HTMLElement ? code.serial : null;
  };
  const upload = (): void => {
    screens.go('code');
    const command = commands.get('upload');
    if (command.ready?.() ?? true) command.run();
    else flash('To upload, plug in a board and choose its port here.');
  };
  const step = (way: 'undo' | 'redo'): void => {
    const name = way === 'undo' ? editor.doc.undoName : editor.doc.redoName;
    let changes: readonly Change[] = [];
    const stop = editor.changed.on((c) => (changes = c));
    editor.doc[way]();
    stop();
    const text = `${way === 'undo' ? 'Undone' : 'Done again'}: ${name}`;
    // What changed may be on the other screen, where nobody sees it change.
    const where = changes.length && changes.every((c) => c.table === 'sketch') ? 'code' : 'circuit';
    if (changes.length && where !== screens.at) flash(`${text}, on the ${where === 'code' ? 'Code' : 'Design'} screen`);
    else say(text);
  };
  const palette = (): void =>
    openPalette([
      ...PARTS.map((def) => ({ name: def.name, words: def.words, kind: 'Part', run: () => (screens.go('circuit'), circuit.place(def)) })),
      ...commands.list
        .filter((c) => c.id !== 'palette')
        // A command of another screen goes there first, so that what it does can be seen.
        .map((c) => ({ name: c.name, words: c.words ?? [], kind: c.group, keys: c.keys?.[0], run: () => (c.screen && screens.go(c.screen), commands.run(c.id)) })),
    ]);

  /** The program of the board in the circuit, which the Code screen builds and runs. Without a board that screen is not made for it. */
  const program = (): Program | null => {
    if (![...editor.circuit.parts.values()].some((part) => editor.defOf(part.type)?.category === 'board')) return null;
    return programOf(screens.peek('code'));
  };
  const programOf = (screen: object | undefined): Program | null => (screen && 'program' in screen ? (screen.program as Program) : null);
  const run = new Run(live, program, ({ text, label, show }) => flash(text, show && { label: label ?? 'Show the mistake', go: show }));

  // Made before the rail, which shows it first: the top bar and the status bar hold pieces of it.
  const circuit: CircuitScreen = circuitScreen({
    run,
    editor,
    live,
    files,
    commands,
    parts: PARTS,
    say,
    serial,
    tour,
    showExamples: () => screens.go('learn'),
    showCode: () => screens.go('code'),
    showInLibrary: (type) => (screens.go('boards'), boards?.show(type)),
  });
  const screens = navigation(
    [
      { id: 'circuit', name: 'Design', icon: 'design', make: () => circuit },
      { id: 'boards', name: 'Library', icon: 'library', make: () => (boards = boardsScreen({ editor, live, commands, parts: PARTS, say, flash, showCircuit: () => screens.go('circuit'), markPin: (pin) => editor.mark(pin) })) },
      {
        id: 'code',
        name: 'Code',
        icon: 'code',
        make: () => {
          const made = codeScreen({ editor, live, commands, code: host.code, parts: PARTS, name: () => files.name, say, flash, showCircuit: () => screens.go('circuit'), built: (found) => (issues = found) });
          // What is built there, also with F5, shows on the Run button of the top bar.
          run.watch(made.program);
          return made;
        },
      },
      { id: 'learn', name: 'Learn', icon: 'learn', make: () => learnScreen({ editor, commands, openExample: (id) => (screens.go('circuit'), commands.run(`example-${id}`)), tour }) },
      {
        id: 'ask',
        name: 'Ask',
        icon: 'ask',
        make: () =>
          askScreen({
            editor,
            live,
            commands,
            parts: PARTS,
            boards: BOARDS,
            issues: () => issues,
            say,
            showParts: (ids) => (screens.go('circuit'), editor.pick(ids)),
            placePart: (def) => (screens.go('circuit'), circuit.place(def)),
            openExample: (id) => (screens.go('circuit'), commands.run(`example-${id}`)),
            go: (screen) => screens.go(screen),
          }),
      },
    ],
    (id) => {
      commands.screen = id;
      commands.refreshed.emit();
    },
  );

  commands.add(...screens.list.map((e, at) => ({ id: `go-${e.id}`, name: `Go to ${e.name}`, group: 'View' as const, keys: [`Ctrl+${at + 1}`], words: ['screen', 'open', 'show'], icon: e.icon, run: () => screens.go(e.id) })));

  const name = h('span', { class: 'project-name' });
  const unsaved = h('span', { class: 'unsaved' });
  const saved = h('span', { class: 'status-saved' });
  const showName = (): void => {
    setText(name, files.name);
    setText(unsaved, editor.readOnly ? 'Read only' : files.unsaved ? '● Not saved' : '');
    attr(name, 'title', files.name);
    setText(saved, editor.readOnly ? 'Read only' : files.unsaved ? 'Not saved' : files.onDisk ? 'Saved' : '');
    document.title = `${files.unsaved ? '● ' : ''}${files.name} – Anu`;
    commands.refreshed.emit();
  };
  files.changed.on(showName);
  showName();

  const themeButton = commands.button('theme', { bare: true });
  const showTheme = (): void => {
    // The button shows what it switches to.
    themeButton.replaceChildren(icon(theme() === 'dark' ? 'sun' : 'moon'));
  };
  themeChanged.on(showTheme);
  showTheme();

  const soundButton = commands.button('sound', { class: 'status-button' });
  const showSound = (): void => {
    soundButton.replaceChildren(icon(sound.on ? 'sound' : 'mute'), h('span', {}, sound.on ? 'Sound on' : 'Sound off'));
    commands.refreshed.emit();
  };
  sound.changed.on(showSound);
  showSound();

  const top = (id: string): HTMLElement => commands.button(id, { bare: true });
  const find = commands.button('palette', { label: 'Find anything', class: 'find' });
  find.append(h('kbd', {}, 'Ctrl K'));
  root.replaceChildren(
    h(
      'div',
      { class: 'anu' },
      h(
        'header',
        { class: 'top' },
        h('strong', { class: 'brand' }, 'Anu'),
        h('div', { class: 'project' }, name, unsaved),
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Project' }, top('new'), top('open'), top('save'), h('span', { class: 'rule' }), top('undo'), top('redo')),
        h('span', { class: 'gap' }),
        h(
          'div',
          { class: 'tools run-tools', role: 'group', 'aria-label': 'Run' },
          runButton(live, commands, run),
          top('pause'),
          top('reset'),
          h('button', { type: 'button', class: 'tool', 'data-top': 'upload', title: 'Send the program to the real board (Ctrl+U on the Code screen)', onclick: upload }, icon('upload'), h('span', {}, 'Upload to board')),
        ),
        h('span', { class: 'gap' }),
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Help and colours' }, find, top('shortcuts'), themeButton),
      ),
      screens.bar,
      screens.stage,
      h('footer', { class: 'status' }, runStatus(live), ...circuit.status, h('span', { class: 'gap' }), saved, soundButton),
      message,
      spoken,
    ),
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) screens.current.escape?.();
    else commands.key(e);
  });
  void files.start();
}

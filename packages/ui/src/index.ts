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
import { setTheme, startTheme, theme, themeChanged } from './app/theme.ts';
import { attr, h, setText } from './core/dom.ts';
import { icon } from './core/icons.ts';
import { circuitScreen, type CircuitScreen } from './circuit/circuit-screen.ts';
import { boardsScreen } from './boards/boards-screen.ts';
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

  const spoken = h('div', { class: 'unseen', 'aria-live': 'polite', role: 'status' });
  const message = h('div', { class: 'message', hidden: true });
  const say = (text: string): void => {
    // The same words twice would not be read again.
    spoken.textContent = spoken.textContent === text ? `${text}\u00a0` : text;
  };
  let messageTimer: ReturnType<typeof setTimeout> | undefined;
  const flash = (text: string): void => {
    setText(message, text);
    attr(message, 'hidden', false);
    say(text);
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => attr(message, 'hidden', true), MESSAGE_FOR);
  };
  editor.refused.on(flash);
  files.news.on(flash);

  let circuit: CircuitScreen;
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
  );
  const step = (way: 'undo' | 'redo'): void => {
    const name = way === 'undo' ? editor.doc.undoName : editor.doc.redoName;
    let changes: readonly Change[] = [];
    const stop = editor.changed.on((c) => (changes = c));
    editor.doc[way]();
    stop();
    const text = `${way === 'undo' ? 'Undone' : 'Done again'}: ${name}`;
    // What changed may be on the other screen, where nobody sees it change.
    const where = changes.length && changes.every((c) => c.table === 'sketch') ? 'code' : 'circuit';
    if (changes.length && where !== screens.at) flash(`${text}, on the ${where === 'code' ? 'Code' : 'Circuit'} screen`);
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

  const screens = navigation(
    [
      { id: 'circuit', name: 'Circuit', icon: 'circuit', make: () => (circuit = circuitScreen({ editor, live, files, commands, parts: PARTS, say })) },
      { id: 'boards', name: '3D Boards', icon: 'board', make: () => boardsScreen({ editor, live, commands, parts: PARTS, say, flash, showCircuit: () => screens.go('circuit'), markPin: (pin) => editor.mark(pin) }) },
      { id: 'code', name: 'Code', icon: 'code', make: () => codeScreen({ editor, live, commands, code: host.code, parts: PARTS, name: () => files.name, say, flash, showCircuit: () => screens.go('circuit'), built: (found) => (issues = found) }) },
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

  const name = h('span', { class: 'project-name' });
  const unsaved = h('span', { class: 'unsaved' });
  const showName = (): void => {
    setText(name, files.name);
    setText(unsaved, editor.readOnly ? 'Read only' : files.unsaved ? '● Not saved' : '');
    document.title = `${files.unsaved ? '● ' : ''}${files.name} – Anu`;
    commands.refreshed.emit();
  };
  files.changed.on(showName);
  showName();

  const themeButton = commands.button('theme', { label: 'Light', class: 'tool tall' });
  const showTheme = (): void => {
    // The button shows what it switches to.
    const dark = theme() === 'dark';
    themeButton.replaceChildren(icon(dark ? 'sun' : 'moon'), h('span', {}, dark ? 'Light' : 'Dark'));
  };
  themeChanged.on(showTheme);
  showTheme();

  const top = (id: string, label?: string): HTMLElement => commands.button(id, { class: 'tool tall', ...(label ? { label } : {}) });
  root.replaceChildren(
    h(
      'div',
      { class: 'anu' },
      h(
        'header',
        { class: 'top' },
        h('strong', { class: 'brand' }, 'Anu'),
        screens.bar,
        h('div', { class: 'project' }, name, unsaved),
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Project' }, top('new', 'New'), top('open'), top('save'), top('undo'), top('redo')),
        h('span', { class: 'gap' }),
        h('div', { class: 'tools', role: 'group', 'aria-label': 'Help and colours' }, top('palette', 'Find'), top('shortcuts', 'Keys'), themeButton),
      ),
      screens.stage,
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

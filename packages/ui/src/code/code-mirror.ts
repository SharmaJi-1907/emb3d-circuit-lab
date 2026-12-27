// The code editor itself. CodeMirror is big, so this file is only fetched when the Code screen is opened.
//
// The app's pages allow no <style> elements (`style-src 'self'`), and CodeMirror would add one to the page. Inside a
// shadow root it uses a style sheet made in script instead, which the rule allows. The design tokens reach into the
// shadow root, so one theme written with them serves the light and the dark colours.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp, cppLanguage } from '@codemirror/lang-cpp';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { python } from '@codemirror/legacy-modes/mode/python';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { Annotation, EditorState, RangeSetBuilder, StateEffect, StateField, Transaction, type Extension } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, gutter, GutterMarker, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { BuildIssue } from '@anu/contract';
import { ARDUINO_WORDS } from './arduino-words.ts';
import { assembly } from './assembly.ts';
import { PYTHON_WORDS } from './python-words.ts';

export interface CodeEditor {
  /** The file that is shown, or undefined before the first. */
  readonly file: string | undefined;
  /** Shows a file. Its text comes from `text` the first time; afterwards its own undo steps and its place are kept. */
  open(name: string, text: string): void;
  /** The text as the editor has it, or undefined for a file it never showed. */
  textOf(name: string): string | undefined;
  /** Takes over a text that changed somewhere else: an undo of the whole project, or another project. */
  setText(name: string, text: string): void;
  rename(name: string, to: string): void;
  /** Throws away what it kept about a file. */
  forget(name: string): void;
  /** The same for every file: another project came. */
  clear(): void;
  /** The marks in the margin and under the code. */
  mark(issues: readonly BuildIssue[]): void;
  /** Puts the cursor there (both from 1) and takes the focus. */
  goTo(line: number, column: number): void;
  focus(): void;
  /** The lines (from 1) at which the user wants the program to stop, in every file the editor holds. */
  stops(): { readonly file: string; readonly line: number }[];
  /** Sets the stop of a line of the shown file, or takes it away. Without a line: that of the cursor. Answers what became of it. */
  toggleStop(line?: number): { readonly line: number; readonly on: boolean } | null;
  /** The stops of a file are on these lines now. */
  setStops(name: string, lines: readonly number[]): void;
  /** Marks the line a stopped program stands at, in the shown file, and brings it into view. Null: it stands nowhere. */
  standAt(line: number | null): void;
}

export interface EditorNeeds {
  /** The user changed a file. */
  change(name: string, text: string): void;
  /** While true, nothing can be typed. */
  readOnly(): boolean;
  /** A stop was set or taken away, or moved to another line with its code. */
  stopsChanged(): void;
}

// Stops, and the line a stopped program stands at. Both are kept by the place where their line begins, so they move
// with their line when the user types above it.
const stopToggled = StateEffect.define<number>();
const stopsSet = StateEffect.define<readonly number[]>();
const stoodAt = StateEffect.define<number | null>();

/** Where the lines with these places begin, each once and in order. */
const lineStarts = (state: EditorState, places: Iterable<number>): number[] => [...new Set([...places].map((at) => state.doc.lineAt(Math.min(at, state.doc.length)).from))].sort((a, b) => a - b);

const stopPlaces = StateField.define<readonly number[]>({
  create: () => [],
  update(places, tr) {
    let next = tr.docChanged ? lineStarts(tr.state, places.map((at) => tr.changes.mapPos(at))) : places;
    for (const effect of tr.effects) {
      if (effect.is(stopsSet)) next = lineStarts(tr.state, effect.value);
      if (effect.is(stopToggled)) next = next.includes(effect.value) ? next.filter((at) => at !== effect.value) : lineStarts(tr.state, [...next, effect.value]);
    }
    return next;
  },
});
const standPlace = StateField.define<number | null>({
  create: () => null,
  update(place, tr) {
    let next = place !== null && tr.docChanged ? tr.state.doc.lineAt(tr.changes.mapPos(place)).from : place;
    for (const effect of tr.effects) if (effect.is(stoodAt)) next = effect.value;
    return next;
  },
  provide: (field) => EditorView.decorations.from(field, (place) => (place === null ? Decoration.none : Decoration.set(Decoration.line({ class: 'cm-stood' }).range(place)))),
});

class Mark extends GutterMarker {
  private readonly look: string;
  constructor(look: string) {
    super();
    this.look = look;
  }
  override eq(other: Mark): boolean {
    return other.look === this.look;
  }
  override toDOM(): Node {
    const el = document.createElement('span');
    el.className = this.look;
    return el;
  }
}
// A round dot for a stop, an arrow for the line the program stands at: two shapes, not only two colours.
const [STOP, STAND, BOTH] = [new Mark('cm-stop'), new Mark('cm-stand'), new Mark('cm-stop cm-stand')];

const toggleAt = (view: EditorView, from: number): boolean => {
  view.dispatch({ effects: stopToggled.of(from) });
  return true;
};
const stopGutter: Extension = [
  stopPlaces,
  standPlace,
  gutter({
    class: 'cm-stops',
    markers(view) {
      const [stops, stand] = [view.state.field(stopPlaces), view.state.field(standPlace)];
      const marks = new RangeSetBuilder<GutterMarker>();
      for (const at of lineStarts(view.state, stand === null ? stops : [...stops, stand])) marks.add(at, at, at !== stand ? STOP : stops.includes(at) ? BOTH : STAND);
      return marks.finish();
    },
    initialSpacer: () => STOP,
    domEventHandlers: { mousedown: (view, line) => toggleAt(view, line.from) },
  }),
];

/** A change that did not come from the user's hands, so it is not told back and is no undo step of the editor. */
const fromOutside = Annotation.define<boolean>();

const colour = (name: string): string => `var(--${name})`;

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: colour('paper'), color: colour('text'), fontSize: '14px' },
  '&.cm-focused': { outline: `2px solid ${colour('accent')}`, outlineOffset: '-2px' },
  '.cm-scroller': { fontFamily: colour('mono'), lineHeight: '1.55', scrollbarWidth: 'thin' },
  '.cm-content': { caretColor: colour('text'), padding: '8px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: colour('text'), borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: colour('code-pick') },
  '.cm-activeLine': { backgroundColor: colour('code-line') },
  '.cm-gutters': { backgroundColor: colour('bg-panel'), color: colour('text-soft'), border: 'none', borderRight: `1px solid ${colour('border')}` },
  '.cm-activeLineGutter': { backgroundColor: colour('code-line'), color: colour('text') },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 4px', minWidth: '28px', cursor: 'pointer' },
  '.cm-stops': { width: '20px' },
  '.cm-stops .cm-gutterElement': { display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  '.cm-stop': { display: 'block', boxSizing: 'border-box', width: '12px', height: '12px', borderRadius: '50%', backgroundColor: colour('danger') },
  // Where a click would put a stop.
  '.cm-stops .cm-gutterElement:hover:empty::before': { content: '""', width: '12px', height: '12px', borderRadius: '50%', border: `2px solid ${colour('danger')}`, boxSizing: 'border-box', opacity: '0.6' },
  '.cm-stand': { display: 'block', boxSizing: 'border-box', width: '0', height: '0', borderStyle: 'solid', borderWidth: '6px 0 6px 10px', borderColor: `transparent transparent transparent ${colour('warn')}`, borderRadius: '0', backgroundColor: 'transparent' },
  // The program stands at a line with a stop: the arrow inside a ring.
  '.cm-stop.cm-stand': { outline: `2px solid ${colour('danger')}`, outlineOffset: '2px', borderRadius: '2px' },
  '.cm-stood': { backgroundColor: colour('warn-soft'), boxShadow: `inset 3px 0 ${colour('warn')}` },
  '.cm-stood.cm-activeLine': { backgroundColor: colour('warn-soft') },
  '.cm-selectionMatch': { backgroundColor: colour('bg-active') },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: colour('accent-soft'), outline: `1px solid ${colour('accent')}` },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: colour('danger-soft'), outline: `1px solid ${colour('danger')}` },
  '.cm-searchMatch': { backgroundColor: colour('warn-soft'), outline: `1px solid ${colour('warn')}` },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: colour('accent-soft'), outline: `2px solid ${colour('accent')}` },
  '.cm-panels': { backgroundColor: colour('bg-panel'), color: colour('text'), borderBottom: `1px solid ${colour('border')}` },
  '.cm-panels.cm-panels-top': { borderBottom: `1px solid ${colour('border')}` },
  '.cm-panel.cm-search': { padding: '6px 10px', fontFamily: colour('font'), fontSize: '14px' },
  '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '14px', marginRight: '8px' },
  '.cm-panel.cm-search input[type=checkbox]': { accentColor: colour('accent') },
  '.cm-textfield': { height: '30px', padding: '0 8px', border: `1px solid ${colour('border-strong')}`, borderRadius: '6px', backgroundColor: colour('bg'), color: colour('text'), fontSize: '14px' },
  '.cm-button': { minHeight: '30px', padding: '2px 9px', border: `1px solid ${colour('border-strong')}`, borderRadius: '6px', backgroundImage: 'none', backgroundColor: colour('bg-raised'), color: colour('text'), fontSize: '14px', cursor: 'pointer' },
  '.cm-button:hover': { backgroundColor: colour('bg-hover') },
  '.cm-panel.cm-search [name=close]': { color: colour('text'), fontSize: '20px', cursor: 'pointer', padding: '0 6px' },
  '.cm-textfield:focus-visible, .cm-button:focus-visible, .cm-panel [name=close]:focus-visible, .cm-panel input:focus-visible': { outline: `2px solid ${colour('accent')}`, outlineOffset: '1px' },
  '.cm-tooltip': { border: `1px solid ${colour('border-strong')}`, borderRadius: '6px', backgroundColor: colour('bg-raised'), color: colour('text'), boxShadow: colour('shadow'), fontFamily: colour('font') },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: colour('mono'), maxHeight: '14em' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: colour('accent-soft'), color: colour('text'), boxShadow: `inset 3px 0 ${colour('accent')}` },
  '.cm-completionDetail': { fontFamily: colour('font'), fontStyle: 'normal', color: colour('text-soft') },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
  '.cm-diagnostic': { padding: '4px 8px', fontFamily: colour('font') },
  '.cm-diagnostic-error': { borderLeft: `4px solid ${colour('danger')}` },
  '.cm-diagnostic-warning': { borderLeft: `4px solid ${colour('warn')}` },
  '.cm-lintRange-error': { backgroundImage: 'none', borderBottom: `2px solid ${colour('danger')}` },
  '.cm-lintRange-warning': { backgroundImage: 'none', borderBottom: `2px dashed ${colour('warn')}` },
  '.cm-gutter-lint': { width: '18px' },
  '.cm-gutter-lint .cm-gutterElement': { padding: '0 2px' },
});

// Colour is never the only sign: keywords are bold and comments are slanted.
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword], color: colour('code-keyword'), fontWeight: '650' },
  { tag: [t.typeName, t.className, t.namespace], color: colour('code-type') },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: colour('code-function') },
  { tag: [t.number, t.bool, t.null, t.atom], color: colour('code-number') },
  { tag: [t.string, t.character, t.special(t.string)], color: colour('code-string') },
  { tag: [t.comment, t.lineComment, t.blockComment], color: colour('code-comment'), fontStyle: 'italic' },
  { tag: [t.processingInstruction, t.meta, t.macroName], color: colour('code-macro') },
  { tag: t.invalid, color: colour('danger'), textDecoration: 'underline wavy' },
]);

/** Offers a list of names while one is typed, also those with a dot in them such as `Serial.println`. */
function namesFrom(list: readonly (readonly [string, string, string])[]): (context: CompletionContext) => CompletionResult | null {
  const options: Completion[] = list.map(([label, detail, type]) => ({ label, detail, type }));
  return (context) => {
    const word = context.matchBefore(/[A-Za-z_][\w.]*/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    return { from: word.from, options, validFor: /^[\w.]*$/ };
  };
}

const [assemblyLanguage, pythonLanguage, rustLanguage] = [StreamLanguage.define(assembly), StreamLanguage.define(python), StreamLanguage.define(rust)];
const KINDS = {
  cpp: [cpp(), cppLanguage.data.of({ autocomplete: namesFrom(ARDUINO_WORDS) }), indentUnit.of('  ')],
  assembly: [assemblyLanguage, indentUnit.of('  ')],
  python: [pythonLanguage, pythonLanguage.data.of({ autocomplete: namesFrom(PYTHON_WORDS) }), indentUnit.of('    ')],
  rust: [rustLanguage, indentUnit.of('    ')],
} as const satisfies Readonly<Record<string, Extension>>;
/** The language of a file, by the end of its name. */
const kindOf = (name: string): keyof typeof KINDS => (name.endsWith('.S') ? 'assembly' : name.endsWith('.py') ? 'python' : name.endsWith('.rs') ? 'rust' : 'cpp');

/** CodeMirror's own words for its search bar, in ours. */
const PHRASES = {
  Find: 'Find',
  Replace: 'Replace with',
  next: 'Next',
  previous: 'Before',
  all: 'Pick all',
  'match case': 'Capitals matter',
  regexp: 'Pattern',
  'by word': 'Whole words',
  replace: 'Replace',
  'replace all': 'Replace all',
  close: 'Close',
};

function sameStart(a: string, b: string): number {
  const most = Math.min(a.length, b.length);
  let i = 0;
  while (i < most && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}

/** The smallest change that turns one text into the other, so the cursor and the view stay where they are. */
function changeTo(old: string, text: string): { from: number; to: number; insert: string } {
  const from = sameStart(old, text);
  let end = 0;
  const most = Math.min(old.length, text.length) - from;
  while (end < most && old.charCodeAt(old.length - 1 - end) === text.charCodeAt(text.length - 1 - end)) end++;
  return { from, to: old.length - end, insert: text.slice(from, text.length - end) };
}

export function codeEditor(parent: HTMLElement, needs: EditorNeeds): CodeEditor {
  const root = parent.attachShadow({ mode: 'open' });
  const states = new Map<string, EditorState>();
  let shown: string | undefined;
  let issues: readonly BuildIssue[] = [];

  const extensions: Extension = [
    stopGutter,
    // A click on the number of a line does the same as one beside it.
    lineNumbers({ domEventHandlers: { mousedown: (view, line) => toggleAt(view, line.from) } }),
    lintGutter(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    indentOnInput(),
    EditorState.tabSize.of(2),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    syntaxHighlighting(highlight),
    theme,
    EditorState.phrases.of(PHRASES),
    EditorState.changeFilter.of((tr) => tr.annotation(fromOutside) === true || !needs.readOnly()),
    EditorView.contentAttributes.of(() => ({ 'aria-label': `Code of ${shown ?? 'the sketch'}. Esc and then Tab leaves the editor.`, spellcheck: 'false' })),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
    EditorView.updateListener.of((update) => {
      if (shown !== undefined && update.startState.field(stopPlaces) !== update.state.field(stopPlaces)) {
        states.set(shown, update.state);
        needs.stopsChanged();
      }
      if (shown === undefined || !update.docChanged) return;
      states.set(shown, update.state);
      if (update.transactions.some((tr) => tr.docChanged && tr.annotation(fromOutside) !== true)) needs.change(shown, update.state.doc.toString());
    }),
  ];
  const fresh = (name: string, doc: string): EditorState => EditorState.create({ doc, extensions: [extensions, KINDS[kindOf(name)]] });
  const view = new EditorView({ parent: root, root, state: EditorState.create({ extensions }) });

  const marksFor = (name: string, state: EditorState): Diagnostic[] =>
    issues.flatMap((issue): Diagnostic[] => {
      if (issue.file !== name || issue.line < 1) return [];
      const line = state.doc.line(Math.min(issue.line, state.doc.lines));
      const from = Math.min(line.to, line.from + Math.max(0, issue.column - 1));
      // From the place the compiler names to the end of the line: a single letter would be too small to see.
      return [{ from: from === line.to ? line.from : from, to: line.to, severity: issue.level, message: issue.hint ? `${issue.hint}\n${issue.text}` : issue.text }];
    });
  const showMarks = (): void => {
    if (shown !== undefined) view.dispatch(setDiagnostics(view.state, marksFor(shown, view.state)));
  };

  return {
    get file() {
      return shown;
    },
    open(name, text) {
      if (shown !== undefined) states.set(shown, view.state);
      const state = states.get(name) ?? fresh(name, text);
      shown = name;
      states.set(name, state);
      view.setState(state);
      showMarks();
    },
    textOf: (name) => (name === shown ? view.state : states.get(name))?.doc.toString(),
    setText(name, text) {
      const state = name === shown ? view.state : states.get(name);
      if (!state) return;
      const old = state.doc.toString();
      if (old === text) return;
      const change = { changes: changeTo(old, text), annotations: [fromOutside.of(true), Transaction.addToHistory.of(false)] };
      if (name === shown) view.dispatch(change);
      else states.set(name, state.update(change).state);
    },
    rename(name, to) {
      const state = name === shown ? view.state : states.get(name);
      if (!state) return;
      states.delete(name);
      // Another kind of file has other colours and other names to offer, so it begins anew.
      if (kindOf(name) === kindOf(to)) states.set(to, state);
      if (shown !== name) return;
      shown = to;
      if (states.has(to)) return;
      const next = fresh(to, state.doc.toString());
      states.set(to, next);
      view.setState(next);
    },
    forget(name) {
      states.delete(name);
      if (shown === name) shown = undefined;
    },
    clear() {
      states.clear();
      shown = undefined;
    },
    mark(next) {
      issues = next;
      showMarks();
    },
    goTo(line, column) {
      const at = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
      const anchor = Math.min(at.to, at.from + Math.max(0, column - 1));
      view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
      view.focus();
    },
    focus: () => view.focus(),
    stops() {
      if (shown !== undefined) states.set(shown, view.state);
      return [...states].flatMap(([file, state]) => state.field(stopPlaces).map((at) => ({ file, line: state.doc.lineAt(at).number })));
    },
    toggleStop(line) {
      if (shown === undefined) return null;
      const { doc, selection } = view.state;
      const at = line === undefined ? doc.lineAt(selection.main.head) : doc.line(Math.min(Math.max(1, line), doc.lines));
      view.dispatch({ effects: stopToggled.of(at.from) });
      return { line: at.number, on: view.state.field(stopPlaces).includes(at.from) };
    },
    setStops(name, lines) {
      const state = name === shown ? view.state : states.get(name);
      if (!state) return;
      const effects = stopsSet.of(lines.filter((line) => line >= 1 && line <= state.doc.lines).map((line) => state.doc.line(line).from));
      if (name === shown) view.dispatch({ effects });
      else states.set(name, state.update({ effects }).state);
    },
    standAt(line) {
      // It stands in one file at most: the mark of every other file goes.
      for (const [name, state] of states) if (name !== shown && state.field(standPlace) !== null) states.set(name, state.update({ effects: stoodAt.of(null) }).state);
      const at = line === null ? null : view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines)).from;
      if (at === view.state.field(standPlace)) return;
      view.dispatch({ effects: at === null ? stoodAt.of(null) : [stoodAt.of(at), EditorView.scrollIntoView(at, { y: 'center' })] });
    },
  };
}

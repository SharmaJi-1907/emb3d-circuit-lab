// The Ask screen: a question, and an answer that Anu looks up or works out from its own data. No model answers here
// and nothing leaves the computer. Each answer shows its values, where they come from, and what to do next.
import type { BoardDef, BuildIssue, PartDef, Source } from '@anu/contract';
import { ask, MAX_QUESTION, starters, type Action, type Answer } from '@anu/search';
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import { EXAMPLES } from '../app/examples.ts';
import type { Live } from '../app/live.ts';
import type { Screen } from '../app/screens.ts';
import { attr, h, type Child } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';
import { knownNow, type AskData } from './known.ts';

export interface AskParts {
  readonly editor: Editor;
  readonly live: Live;
  readonly commands: Commands;
  readonly parts: readonly PartDef[];
  readonly boards: readonly BoardDef[];
  /** What the last build found. Null: nothing was built yet. Without it, questions about the compiler ask for a build. */
  issues?(): readonly BuildIssue[] | null;
  /** Speaks to people who use a screen reader. */
  say(text: string): void;
  /** Goes to the Design screen and picks these parts there. */
  showParts(ids: readonly string[]): void;
  /** Goes to the Design screen with this part ready to put down. */
  placePart(def: PartDef): void;
  /** Goes to the Design screen and opens this example. */
  openExample(id: string): void;
  go(screen: Extract<Action, { do: 'go' }>['screen']): void;
}

/** Answers kept on the screen. Older ones go, so the page never grows without end. */
const MOST = 30;

const KINDS: Readonly<Record<Answer['status'], { readonly name: string; readonly icon: IconName }>> = {
  answer: { name: 'Answer', icon: 'check' },
  cannot: { name: 'I need more', icon: 'info' },
  unknown: { name: 'No data', icon: 'help' },
};
/** What the list under an answer is, for each kind of answer. */
const STEPS: Readonly<Partial<Record<Answer['topic'], string>>> = { sum: 'How it is worked out', code: 'What the compiler said', how: 'What else to know' };
const ACTION_ICONS: Readonly<Record<Action['do'], IconName>> = { show: 'pointer', place: 'plus', example: 'open', go: 'go' };

const capital = (text: string): string => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

/** What is said aloud for an answer: short, and without the lists. */
export const spoken = (answer: Answer): string => `${KINDS[answer.status].name}. ${answer.text}`;

const sourceItem = (s: Source): HTMLElement => h('li', {}, h('span', { class: 'soft' }, `${capital(s.for)}: `), s.title, s.url !== undefined && h('span', { class: 'ask-url' }, s.url));

export function askScreen(parts: AskParts): Screen {
  const data: AskData = { editor: parts.editor, live: parts.live, commands: parts.commands, parts: parts.parts, boards: parts.boards, examples: EXAMPLES, ...(parts.issues ? { issues: parts.issues } : {}) };
  /** The questions asked, the newest last, for the Up key. */
  const asked: string[] = [];
  /** How many answers were given. Each one keeps its number, so it can be found again when newer ones stand above it. */
  let given = 0;

  const field = h('input', {
    class: 'field ask-field',
    id: 'ask-field',
    type: 'text',
    maxlength: MAX_QUESTION,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'For example: what resistor for a red LED on 5 V?',
    'aria-describedby': 'ask-about',
    onkeydown: (e: KeyboardEvent) => {
      // Up in an empty field brings the last question back, to ask it again or change it.
      if (e.key !== 'ArrowUp' || field.value || !asked.length) return;
      e.preventDefault();
      field.value = asked.at(-1)!;
    },
  });
  const list = h('div', { class: 'ask-answers' });
  const clear = h('button', { type: 'button', class: 'button small', onclick: () => empty() }, icon('bin'), h('span', {}, 'Clear the answers'));
  // The answers come straight under the question, so the newest one is read without scrolling. Before the first
  // question there is nothing to show, and the questions to try stand there.
  const answers = h('section', { class: 'ask-block', 'aria-label': 'Answers', hidden: true }, h('div', { class: 'ask-list-head' }, h('h3', {}, 'Answers'), clear), list);
  const empty = (): void => {
    list.replaceChildren();
    attr(answers, 'hidden', true);
    parts.say('The answers are cleared');
    field.focus();
  };

  const act = (action: Action): void => {
    if (action.do === 'show') parts.showParts(action.parts);
    else if (action.do === 'example') parts.openExample(action.id);
    else if (action.do === 'go') parts.go(action.screen);
    else {
      const def = parts.parts.find((d) => d.type === action.type);
      if (def) parts.placePart(def);
    }
  };

  const chip = (question: string): HTMLElement => h('button', { type: 'button', class: 'button small ask-chip', 'data-ask': question, onclick: () => answerTo(question) }, question);
  const block = (name: string, ...children: Child[]): HTMLElement => h('div', { class: 'ask-block' }, h('h4', {}, name), ...children);

  /** One answer on the page. Every text goes in as text: a question can hold anything. */
  function card(question: string, answer: Answer): HTMLElement {
    const kind = KINDS[answer.status];
    return h(
      'article',
      { class: 'ask-answer', 'data-answer': ++given, 'data-status': answer.status, 'data-topic': answer.topic },
      h('h3', { class: 'ask-question' }, h('span', { class: 'soft' }, 'You asked: '), question || '(nothing)'),
      h('div', { class: 'ask-head' }, h('span', { class: 'ask-kind' }, icon(kind.icon), kind.name), h('strong', {}, answer.title)),
      h('p', { class: 'ask-text' }, answer.text),
      answer.values.length > 0 &&
        h('dl', { class: 'ask-values' }, ...answer.values.map((v) => h('div', { 'data-value': v.id }, h('dt', {}, v.name), h('dd', {}, v.text)))),
      answer.steps.length > 0 && block(answer.topic === 'sum' && answer.status !== 'answer' ? 'The formula' : (STEPS[answer.topic] ?? 'More'), h('ul', { class: 'ask-steps' }, ...answer.steps.map((s) => h('li', {}, s)))),
      answer.actions.length > 0 &&
        h(
          'div',
          { class: 'ask-actions' },
          ...answer.actions.map((a) => h('button', { type: 'button', class: 'button small', 'data-action': a.do, onclick: () => act(a) }, icon(ACTION_ICONS[a.do]), h('span', {}, a.label))),
        ),
      answer.sources.length > 0 && block('Where this comes from', h('ul', { class: 'ask-sources' }, ...answer.sources.map(sourceItem))),
      answer.related.length > 0 && block(answer.status === 'answer' ? 'You can also ask' : 'Questions I can answer', h('div', { class: 'ask-chips' }, ...answer.related.map(chip))),
    );
  }

  function answerTo(question: string): void {
    let answer: Answer;
    try {
      answer = ask(question, knownNow(data));
    } catch (error) {
      // A mistake in Anu must not look like an answer, and must not stop the screen.
      answer = { status: 'cannot', topic: 'none', title: 'Anu could not answer', text: `Something went wrong inside Anu while it looked for the answer: ${error instanceof Error ? error.message : String(error)}`, values: [], steps: [], sources: [], actions: [], related: [] };
    }
    const text = question.trim();
    if (text && asked.at(-1) !== text) asked.push(text);
    list.prepend(card(text.slice(0, MAX_QUESTION), answer));
    while (list.children.length > MOST) list.lastElementChild?.remove();
    attr(answers, 'hidden', false);
    parts.say(spoken(answer));
    field.value = '';
    field.focus();
    scroll.scrollTop = 0;
  }

  const scroll = h(
    'div',
    { class: 'ask-scroll scroll' },
    h(
      'div',
      { class: 'ask-column' },
      h('h2', {}, 'Ask Anu'),
      h(
        'p',
        { class: 'ask-about', id: 'ask-about' },
        icon('info'),
        h('span', {}, 'Answers come from Anu’s own data: its parts and boards, formulas, your open circuit and your last build. ', h('strong', {}, 'No internet and no AI model is used.'), ' When Anu has no data, it says so and does not guess.'),
      ),
      h(
        'form',
        {
          class: 'ask-form',
          onsubmit: (e: SubmitEvent) => {
            e.preventDefault();
            answerTo(field.value);
          },
        },
        h('label', { for: 'ask-field' }, 'Your question'),
        h('div', { class: 'ask-row' }, field, h('button', { type: 'submit', class: 'button main' }, icon('send'), h('span', {}, 'Ask'))),
      ),
      answers,
      h('div', { class: 'ask-block' }, h('h3', {}, 'Try one of these'), h('div', { class: 'ask-chips', 'data-starters': '' }, ...starters(knownNow(data)).map(chip))),
    ),
  );

  return {
    el: h('section', { class: 'ask', 'aria-label': 'Ask' }, scroll),
    shown: () => field.focus(),
    escape: () => {
      field.value = '';
      field.focus();
    },
  };
}

// The Learn screen: a first circuit in a minute, and every example as a card with its own small schematic.
import type { Commands } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import { EXAMPLES, GROUPS, type Example } from '../app/examples.ts';
import type { Screen } from '../app/screens.ts';
import { h } from '../core/dom.ts';
import { icon } from '../core/icons.ts';
import { examplePicture } from './example-picture.ts';
import { LESSONS } from './lessons.ts';

export interface LearnParts {
  readonly editor: Editor;
  readonly commands: Commands;
  openExample(id: string): void;
  tour(): void;
}

const FIRST_CIRCUIT: readonly (readonly [title: string, text: string])[] = [
  ['Put down three parts', 'On the Design screen, drag a Battery, a Resistor and an LED from Parts onto the page.'],
  ['Join them in a ring', 'Drag from a pin to the next pin to draw a wire: battery to resistor, resistor to LED, LED back to the battery.'],
  ['Add a ground', 'Drag a Ground onto the page and join it to the battery’s minus pin. Every circuit needs one.'],
  ['Press Run', 'Press Run at the top, or the P key. The LED lights and dots show the current.'],
  ['Change a value', 'Click the resistor and type a larger resistance. The LED gets dimmer at once.'],
];

const TIPS: readonly (readonly [name: string, text: string])[] = [
  ['Pick', 'Click a part to see and change its values.'],
  ['Wire', 'Drag from one pin to another. Click empty paper for a corner.'],
  ['Move the page', 'Hold Space and drag, or scroll with two fingers.'],
  ['Zoom', 'Turn the mouse wheel.'],
  ['Find anything', 'Press Ctrl+K.'],
];

export function learnScreen({ editor, commands, openExample, tour }: LearnParts): Screen {
  const title = h('h1', { tabindex: -1 }, 'Learn');
  const card = (x: Example): HTMLElement => {
    const lesson = LESSONS[x.id];
    return h(
      'li',
      { class: 'lesson' },
      h('div', { class: 'lesson-picture' }, examplePicture(x, editor.defOf)),
      h(
        'div',
        { class: 'lesson-body' },
        lesson && h('span', { class: 'level' }, lesson.level),
        h('h3', {}, x.name),
        h('p', { class: 'soft' }, x.about),
        lesson && h('p', { class: 'lesson-learn' }, h('strong', {}, 'You learn: '), lesson.learn),
        lesson?.try && h('p', { class: 'lesson-learn' }, h('strong', {}, 'Try: '), lesson.try),
      ),
      h('div', { class: 'lesson-foot' }, h('button', { type: 'button', class: 'button small main', 'data-example': x.id, 'aria-label': `Open the example ${x.name}`, onclick: () => openExample(x.id) }, 'Open')),
    );
  };
  const groups = GROUPS.map(([id, name]) =>
    h('section', { class: 'lessons', 'aria-labelledby': `lessons-${id}` }, h('h2', { id: `lessons-${id}` }, name), h('ul', { class: 'lesson-grid' }, ...EXAMPLES.filter((x) => x.group === id).map(card))),
  );
  const first = h(
    'section',
    { class: 'first-circuit', 'aria-labelledby': 'first-circuit' },
    h(
      'div',
      { class: 'first-steps' },
      h('h2', { id: 'first-circuit' }, 'Your first circuit in 1 minute'),
      h('ol', { class: 'steps' }, ...FIRST_CIRCUIT.map(([name, text]) => h('li', {}, h('strong', {}, name), h('span', { class: 'soft' }, text)))),
      h(
        'div',
        { class: 'learn-buttons' },
        h('button', { type: 'button', class: 'button small main', 'data-learn': 'tour', onclick: tour }, icon('play'), h('span', {}, 'Take the tour')),
        h('button', { type: 'button', class: 'button small', onclick: () => openExample('led') }, 'Show me the finished circuit'),
      ),
    ),
    h(
      'div',
      { class: 'good-to-know' },
      h('h2', {}, 'Good to know'),
      h('dl', { class: 'learn-tips' }, ...TIPS.map(([name, text]) => h('div', {}, h('dt', {}, name), h('dd', { class: 'soft' }, text)))),
      commands.button('shortcuts', { label: 'All shortcuts', class: 'button small' }),
    ),
  );
  const el = h(
    'main',
    { class: 'learn', 'aria-label': 'Learn' },
    h(
      'div',
      { class: 'learn-scroll scroll' },
      h('div', { class: 'learn-inner' }, h('header', { class: 'learn-head' }, title, h('p', { class: 'soft' }, 'Start with a circuit that works, then change it and see what happens. Every example opens on the Design screen.')), first, ...groups),
    ),
  );
  return { el, shown: () => title.focus({ preventScroll: true }) };
}

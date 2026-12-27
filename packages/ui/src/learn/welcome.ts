// What an empty page shows: three ways to begin on the first start, and one quiet line after that.
import type { Editor } from '../app/editor.ts';
import type { Tools } from '../circuit/tools.ts';
import { attr, h } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';

const KEY = 'anu:welcome';

export interface WelcomeActions {
  examples(): void;
  tour(): void;
}

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === 'done';
  } catch {
    // Storage can be switched off. Then the welcome comes again next time.
    return false;
  }
}

export function welcome(editor: Editor, tools: Tools, actions: WelcomeActions): HTMLElement {
  const choice = (id: string, picture: IconName, name: string, text: string, run: () => void): HTMLElement =>
    h('button', { type: 'button', class: 'welcome-choice', 'data-welcome': id, onclick: run }, icon(picture), h('span', { class: 'welcome-words' }, h('strong', {}, name), h('span', { class: 'soft' }, text)));
  const full = h(
    'div',
    { class: 'welcome-full' },
    h('h2', {}, 'Welcome to Anu'),
    h('p', { class: 'soft' }, 'Build a circuit, run it, and see what every part does. How would you like to begin?'),
    h(
      'div',
      { class: 'welcome-choices' },
      choice('empty', 'fresh', 'Start empty', 'Drag parts from the left onto the page.', () => finish()),
      choice('examples', 'circuit', 'Open an example', 'Circuits that work, ready to change.', actions.examples),
      choice('tour', 'play', 'Take the tour', 'One minute round the window.', actions.tour),
    ),
  );
  const small = h('p', { class: 'welcome-hint soft' }, 'Drag a part from the left onto this page.');
  const el = h('section', { class: 'welcome', 'aria-label': 'Start' }, full, small);
  const look = (done: boolean): void => {
    el.classList.toggle('small', done);
    attr(full, 'hidden', done);
    attr(small, 'hidden', !done);
  };
  const finish = (): void => {
    try {
      localStorage.setItem(KEY, 'done');
    } catch {
      // As above.
    }
    look(true);
    // The button that had the focus is gone: the keys go to the page, where the work begins.
    el.parentElement?.querySelector<HTMLElement>('[role=application]')?.focus({ preventScroll: true });
  };
  const update = (): void => attr(el, 'hidden', editor.circuit.parts.size + editor.circuit.wires.size > 0 || tools.mode.kind !== 'idle');
  editor.changed.on(update);
  tools.changed.on(update);
  look(seen());
  update();
  return el;
}

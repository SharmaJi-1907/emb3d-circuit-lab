// The navigation: the rail on the left. A new screen is one more entry in the list given to `navigation`.
import { attr, h } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon, type IconName } from '../core/icons.ts';

export interface Screen {
  readonly el: HTMLElement;
  /** It is in front now, and may take the focus. */
  shown?(): void;
  /** Esc was pressed and nothing in front of the screen wanted it. */
  escape?(): void;
}

export interface ScreenEntry {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  /** Made when it is first shown. */
  make(): Screen;
}

export interface Navigation {
  readonly bar: HTMLElement;
  readonly stage: HTMLElement;
  /** In the order of the rail. */
  readonly list: readonly Omit<ScreenEntry, 'make'>[];
  readonly current: Screen;
  /** The name of the screen in front. */
  readonly at: string;
  go(id: string): void;
  /** The screen itself, made if need be and left where it is: for a piece of it that another screen shows too. */
  peek(id: string): Screen | undefined;
}

/** `opened` is told which screen is in front, before the screen itself is. */
export function navigation(entries: readonly [ScreenEntry, ...ScreenEntry[]], opened: (id: string) => void = () => {}): Navigation {
  const made = new Map<string, Screen>();
  const stage = h('div', { class: 'stage' });
  const buttons = new Map(entries.map((e) => [e.id, h('button', { type: 'button', class: 'screen', 'data-screen': e.id, onclick: () => go(e.id) }, icon(e.icon), h('span', {}, e.name))]));
  let now: Screen;
  let at = entries[0].id;
  const make = (entry: ScreenEntry): Screen => {
    let screen = made.get(entry.id);
    if (!screen) {
      made.set(entry.id, (screen = entry.make()));
      attr(screen.el, 'hidden', true);
      stage.append(screen.el);
    }
    return screen;
  };
  const go = (id: string): void => {
    const entry = entries.find((e) => e.id === id) ?? entries[0];
    at = entry.id;
    const screen = make(entry);
    now = screen;
    opened(entry.id);
    for (const [other, s] of made) attr(s.el, 'hidden', other !== entry.id);
    for (const [other, b] of buttons) attr(b, 'aria-current', other === entry.id ? 'page' : null);
    screen.shown?.();
  };
  go(entries[0].id);
  soon(() => now.shown?.());
  return {
    bar: h('nav', { class: 'screens', 'aria-label': 'Screens' }, ...buttons.values()),
    stage,
    list: entries,
    get current() {
      return now;
    },
    get at() {
      return at;
    },
    go,
    peek: (id) => {
      const entry = entries.find((e) => e.id === id);
      return entry && make(entry);
    },
  };
}

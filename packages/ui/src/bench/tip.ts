// The small note beside the pointer that says what it is over.
import { attr, h, setText } from '../core/dom.ts';

export interface Tip {
  readonly el: HTMLElement;
  /** Shows up to two lines at a place inside the bench, or hides with null. */
  show(lines: readonly [string, string?] | null, x?: number, y?: number): void;
}

export function makeTip(): Tip {
  const [title, more] = [h('strong'), h('span')];
  // Read out through the status line of the window when something is picked, so this one stays silent.
  const el = h('div', { class: 'bench-tip', hidden: true, 'aria-hidden': 'true' }, title, more);
  return {
    el,
    show(lines, x = 0, y = 0) {
      attr(el, 'hidden', lines === null);
      if (!lines) return;
      setText(title, lines[0]);
      setText(more, lines[1] ?? '');
      el.style.translate = `${Math.round(x + 14)}px ${Math.round(y + 16)}px`;
    },
  };
}

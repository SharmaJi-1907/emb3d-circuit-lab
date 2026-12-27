// A walk round the window: a small card beside each thing it names, and a ring round the thing. Nothing is blocked meanwhile.
import { attr, h, setText } from '../core/dom.ts';

interface Step {
  /** The thing it is about. A step whose thing is not on the screen is left out. */
  readonly at: string;
  readonly title: string;
  readonly text: string;
}

const STEPS: readonly Step[] = [
  { at: '.library', title: 'Parts', text: 'Search here, or pick a category. Drag a part onto the page, or click it and then click the page.' },
  { at: '.page-area', title: 'The schematic', text: 'Your circuit is drawn here. Drag from one pin to another to join them with a wire.' },
  { at: '.view-switch', title: 'Two ways to see it', text: 'Schematic shows the drawing, 3D breadboard shows the real parts, and Both puts them side by side.' },
  { at: '[data-command="power"]', title: 'Run', text: 'Run starts the simulation. Then click a part to see its volts and current.' },
  { at: '.drawer-tabs', title: 'Instruments', text: 'The oscilloscope, the serial monitor and the warnings open from here.' },
  { at: 'nav.screens', title: 'The other screens', text: 'Library has every part and board with its pins and data sheet. Code is for programs, Learn has the examples, and Ask answers questions.' },
  { at: '[data-command="palette"]', title: 'Find anything', text: 'Press Ctrl+K and type what you want: a part, a command or an example.' },
];

/** Between the card and its thing, and between anything and the edge of the window. */
const AIR = 10;
/** The ring stands this far outside the thing. */
const RING = 3;
const EDGE = 2;

const onScreen = (step: Step): HTMLElement | null => {
  const el = document.querySelector<HTMLElement>(step.at);
  return el?.checkVisibility() && el.getBoundingClientRect().width > 0 ? el : null;
};

export function startTour(go: (screen: string) => void, say: (text: string) => void): void {
  if (document.querySelector('.tour')) return;
  const before = document.activeElement;
  go('circuit');
  const steps = STEPS.filter(onScreen);
  if (!steps.length) return;
  let now = 0;

  const count = h('p', { class: 'tour-count soft' });
  const title = h('h2', {});
  const text = h('p', { class: 'tour-text', id: 'tour-text' });
  const last = h('button', { type: 'button', class: 'button small', 'data-tour': 'back', onclick: () => show(now - 1) }, 'Back');
  const next = h('button', { type: 'button', class: 'button small main', 'data-tour': 'next', onclick: () => (now + 1 < steps.length ? show(now + 1) : end()) });
  const close = h('button', { type: 'button', class: 'button small bare', 'data-tour': 'end', onclick: () => end() }, 'End the tour');
  const card = h('div', { class: 'tour', role: 'dialog', 'aria-label': 'Tour', 'aria-describedby': 'tour-text' }, count, title, text, h('div', { class: 'tour-buttons' }, close, h('span', { class: 'gap' }), last, next));
  const ring = h('div', { class: 'tour-ring', 'aria-hidden': 'true' });

  const place = (): void => {
    const thing = onScreen(steps[now]!);
    attr(ring, 'hidden', !thing);
    const [w, k] = [card.offsetWidth, card.offsetHeight];
    const [ww, wk] = [innerWidth, innerHeight];
    const r = thing?.getBoundingClientRect() ?? new DOMRect(ww / 2, wk / 2, 0, 0);
    // The ring stays inside the window, also round something that touches its edge.
    const edge = (v: number, most: number): number => Math.round(Math.max(EDGE, Math.min(most - EDGE, v)));
    const [left, top] = [edge(r.left - RING, ww), edge(r.top - RING, wk)];
    Object.assign(ring.style, { left: `${left}px`, top: `${top}px`, width: `${edge(r.right + RING, ww) - left}px`, height: `${edge(r.bottom + RING, wk) - top}px` });
    // Beside the thing where there is room: right, below, left, above. Something as large as the page gets the card inside it, at the top.
    const across = r.height > k ? r.top + 12 : r.top + r.height / 2 - k / 2;
    const along = r.left + r.width / 2 - w / 2;
    const [x, y] =
      r.right + AIR + w + AIR <= ww ? [r.right + AIR, across]
      : r.bottom + AIR + k + AIR <= wk ? [along, r.bottom + AIR]
      : r.left - AIR - w >= AIR && r.width < ww / 2 ? [r.left - AIR - w, across]
      : r.top - AIR - k >= AIR ? [along, r.top - AIR - k]
      : [along, r.top + 16];
    card.style.transform = `translate(${Math.round(Math.max(AIR, Math.min(ww - w - AIR, x)))}px, ${Math.round(Math.max(AIR, Math.min(wk - k - AIR, y)))}px)`;
  };
  const show = (to: number): void => {
    now = Math.max(0, Math.min(steps.length - 1, to));
    const step = steps[now]!;
    setText(count, `Step ${now + 1} of ${steps.length}`);
    setText(title, step.title);
    setText(text, step.text);
    setText(next, now + 1 < steps.length ? 'Next' : 'Done');
    attr(last, 'hidden', now === 0);
    place();
    next.focus({ preventScroll: true });
    say(`Step ${now + 1} of ${steps.length}. ${step.title}. ${step.text}`);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    // Esc ends the tour and nothing else: the screen behind keeps what is picked.
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  const end = (): void => {
    document.removeEventListener('keydown', key, true);
    removeEventListener('resize', place);
    card.remove();
    ring.remove();
    // Back to where the tour was started from, or to the page when that is on another screen.
    const back = before instanceof HTMLElement && before.checkVisibility() ? before : document.querySelector<HTMLElement>('[role=application]');
    back?.focus({ preventScroll: true });
    say('The tour has ended.');
  };

  document.addEventListener('keydown', key, true);
  addEventListener('resize', place);
  document.body.append(ring, card);
  show(0);
}

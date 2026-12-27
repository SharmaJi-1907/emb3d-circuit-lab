// The circuit as plain text: every part, its value, and what each of its pins is joined to.
import type { Editor } from '../app/editor.ts';
import type { Live } from '../app/live.ts';
import { attr, h } from '../core/dom.ts';
import { soon } from '../core/frame.ts';
import { icon } from '../core/icons.ts';
import { Signal } from '../core/signal.ts';
import { joinedTo, listWords, pinsByNet, shownValue } from '../logic/describe.ts';

export class TextList {
  readonly el: HTMLElement;
  readonly chosen = new Signal<string>();
  readonly closed = new Signal();
  private readonly body = h('div', { class: 'scroll' });
  private readonly editor: Editor;
  private readonly live: Live;

  constructor(editor: Editor, live: Live) {
    this.editor = editor;
    this.live = live;
    this.el = h(
      'section',
      { class: 'text-list', 'aria-label': 'Circuit as text', hidden: true },
      h('div', { class: 'panel-head' }, h('h2', { tabindex: -1 }, 'Circuit as text'), h('span', { class: 'gap' }), h('button', { type: 'button', class: 'button small bare', 'aria-label': 'Close the list', title: 'Close the list', onclick: () => this.closed.emit() }, icon('close'))),
      this.body,
    );
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      this.closed.emit();
    });
    editor.changed.on(() => soon(this.update));
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(open: boolean): void {
    attr(this.el, 'hidden', !open);
    if (!open) return;
    this.update();
    this.el.querySelector('h2')?.focus();
  }

  private readonly update = (): void => {
    if (!this.open) return;
    const { circuit, defOf } = this.editor;
    const { nets } = this.live;
    const pins = pinsByNet(circuit, defOf, nets);
    const parts = [...circuit.parts.values()].sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
    const rows = parts.map((part) => {
      const def = defOf(part.type);
      const value = shownValue(part, def);
      return h(
        'li',
        {},
        h('button', { type: 'button', class: 'link', 'data-id': part.id, onclick: () => this.chosen.emit(part.id) }, part.label),
        ` ${def?.name ?? 'Unknown part'}${value ? `, ${value}` : ''}`,
        h('ul', {}, ...(def?.pins ?? []).map((pin) => h('li', {}, `${def?.pins.length === 1 ? '' : 'Pin '}${pin.name}: joined to ${listWords(joinedTo(circuit, defOf, nets, { part: part.id, pin: pin.id }, pins)) || 'nothing'}`))),
      );
    });
    this.body.replaceChildren(rows.length ? h('ul', { class: 'text-parts' }, ...rows) : h('p', { class: 'soft' }, 'The page is empty.'));
  };
}

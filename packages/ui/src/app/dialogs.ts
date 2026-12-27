// Questions and lists in the middle of the window. The browser's own <dialog> keeps the focus inside.
import { h, type Child } from '../core/dom.ts';

export interface Choice<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly look?: 'main' | 'danger';
}

let numbers = 0;
/** A damaged file can have thousands of problems. Nobody reads more than the first few. */
const MOST_LINES = 20;

/** A dialog with a title, a body and a row of buttons. It is gone from the page once it is closed. */
export function openDialog(title: string, body: Child[], footer: Child[], wide = false): HTMLDialogElement {
  const id = `dialog-${++numbers}`;
  const el = h(
    'dialog',
    { class: wide ? 'dialog wide' : 'dialog', 'aria-labelledby': id },
    h('h2', { id }, title),
    h('div', { class: 'dialog-body' }, ...body),
    h('div', { class: 'dialog-buttons' }, ...footer),
  );
  el.addEventListener('close', () => el.remove());
  document.body.append(el);
  el.showModal();
  return el;
}

/** Asks a question. Null when the user presses Esc. */
export function ask<T extends string>(title: string, text: string, choices: readonly Choice<T>[], list: readonly string[] = []): Promise<T | null> {
  const lines = list.length > MOST_LINES ? [...list.slice(0, MOST_LINES), `And ${list.length - MOST_LINES} more.`] : list;
  return new Promise((resolve) => {
    const buttons = choices.map((c) => {
      // Answered at once: the browser's `close` event only comes with the next frame, and until then a second question would be ignored.
      const el = h('button', { type: 'button', class: `button ${c.look ?? ''}`.trim(), onclick: () => (dialog.close(), resolve(c.id)) }, c.label);
      if (c.look === 'main') el.autofocus = true;
      return el;
    });
    const dialog = openDialog(title, [h('p', {}, text), lines.length > 0 && h('ul', { class: 'plain' }, ...lines.map((t) => h('li', {}, t)))], buttons);
    dialog.addEventListener('close', () => resolve(null));
  });
}

export const tell = (title: string, text: string, list: readonly string[] = []): Promise<'ok' | null> =>
  ask(title, text, [{ id: 'ok', label: 'OK', look: 'main' }], list);

/** Asks for one line of text. Null when cancelled. */
export function askText(title: string, label: string, value: string, button: string): Promise<string | null> {
  return new Promise((resolve) => {
    let answer: string | null = null;
    const input = h('input', { class: 'field', value, maxlength: 80, autofocus: true });
    const form = h(
      'form',
      {
        id: `form-${++numbers}`,
        onsubmit: (e: Event) => {
          e.preventDefault();
          answer = input.value.trim() || null;
          if (answer) dialog.close();
        },
      },
      h('label', { class: 'stack' }, label, input),
    );
    const dialog = openDialog(title, [form], [
      h('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Cancel'),
      h('button', { type: 'submit', class: 'button main', form: form.id }, button),
    ]);
    input.select();
    dialog.addEventListener('close', () => resolve(answer));
  });
}

/** Lets the user pick one line of a list. */
export function askOne(title: string, items: readonly string[], empty: string): Promise<string | null> {
  return new Promise((resolve) => {
    let answer: string | null = null;
    const rows = items.map((item) => h('li', {}, h('button', { type: 'button', class: 'row', onclick: () => ((answer = item), dialog.close()) }, item)));
    const dialog = openDialog(title, [items.length ? h('ul', { class: 'rows' }, ...rows) : h('p', {}, empty)], [
      h('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Cancel'),
    ]);
    dialog.addEventListener('close', () => resolve(answer));
  });
}

/** Shows something longer to read. */
export function show(title: string, ...body: Child[]): void {
  const dialog = openDialog(title, body, [h('button', { type: 'button', class: 'button main', autofocus: true, onclick: () => dialog.close() }, 'Close')], true);
}

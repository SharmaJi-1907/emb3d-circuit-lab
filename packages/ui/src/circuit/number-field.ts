// A field for a value with a unit. It takes 4k7 as well as 4.7k, and says clearly what is wrong.
import type { NumberProp } from '@anu/contract';
import { attr, h, setText } from '../core/dom.ts';
import { formatValue, nudge, parseFor, valueText } from '../logic/values.ts';

let numbers = 0;

export interface NumberField {
  readonly el: HTMLElement;
  /** Shows a value, but never over what the user is typing. */
  set(value: number): void;
}

export function numberField(prop: NumberProp, value: number, change: (value: number) => boolean): NumberField {
  const id = `value-${++numbers}`;
  let now = value;
  let typed = false;
  const error = h('p', { class: 'error', id: `${id}-error`, role: 'alert', hidden: true });
  const input = h('input', {
    id,
    class: 'field number',
    value: valueText(value, prop.unit),
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-describedby': `${id}-error`,
    title: `From ${formatValue(prop.min, prop.unit)} to ${formatValue(prop.max, prop.unit)}. Arrow up and down change it.`,
  });
  const complain = (text: string): void => {
    setText(error, text);
    attr(error, 'hidden', !text);
    attr(input, 'aria-invalid', text ? 'true' : null);
  };
  const write = (v: number): void => {
    now = v;
    typed = false;
    input.value = valueText(v, prop.unit);
    complain('');
  };
  const commit = (): void => {
    if (!typed) return;
    const parsed = parseFor(prop, input.value);
    if (!parsed.ok) complain(parsed.text);
    else if (change(parsed.value)) write(parsed.value);
  };
  input.addEventListener('input', () => {
    typed = true;
    // Being wrong half way through typing is normal. A complaint goes away as soon as the value is right.
    if (!error.hidden && parseFor(prop, input.value).ok) complain('');
  });
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      commit();
      if (error.hidden) input.select();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      write(now);
      input.select();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const parsed = parseFor(prop, input.value);
      const next = nudge(prop, parsed.ok ? parsed.value : now, e.key === 'ArrowUp');
      if (change(next)) write(next);
    }
  });
  return {
    el: h('div', { class: 'stack' }, h('label', { for: id }, prop.label), h('div', { class: 'with-unit' }, input, prop.unit && h('span', { class: 'unit' }, prop.unit)), error),
    set: (v) => {
      if (v !== now && !(typed && document.activeElement === input)) write(v);
    },
  };
}

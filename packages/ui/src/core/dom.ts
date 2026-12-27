// Making elements. Text always goes in as text, never as HTML.

export type Child = Node | string | null | undefined | false;
type Value = string | number | boolean | null | undefined;
export type Attributes = Readonly<Record<string, Value | ((event: never) => void)>>;

/** `h('button', { class: 'x', onclick: fn }, 'Text')` */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') el.addEventListener(name.slice(2), value as (event: Event) => void);
    else attr(el, name, value);
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag: string, attributes: Readonly<Record<string, Value>> = {}, ...children: Node[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) attr(el, name, value);
  el.append(...children);
  return el;
}

/** Sets an attribute only when it changes, so live updates cost nothing when nothing is new. */
export function attr(el: Element, name: string, value: Value): void {
  if (value === false || value === null || value === undefined) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
    return;
  }
  const text = value === true ? '' : String(value);
  if (el.getAttribute(name) !== text) el.setAttribute(name, text);
}

export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** Whether keys typed now belong to a field and not to a shortcut. The code editor marks itself with `data-typing`. */
export const isTyping = (target: EventTarget | null): boolean =>
  (target instanceof Element && target.closest('[data-typing]') !== null) ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && !['checkbox', 'button', 'radio'].includes(target.type));

/** Fields take over their value when they lose the focus. This makes one do so now, and gives the focus back. */
export function finishTyping(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLInputElement) || !isTyping(field)) return;
  field.blur();
  field.focus();
}

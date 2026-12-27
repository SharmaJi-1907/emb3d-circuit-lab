// Every action a user can take has a name here. Buttons, keys and the command palette all use this one list.
import { attr, h, isTyping } from '../core/dom.ts';
import { icon, type IconName } from '../core/icons.ts';
import { Signal } from '../core/signal.ts';

export interface Command {
  readonly id: string;
  readonly name: string;
  readonly group: 'File' | 'Edit' | 'Circuit' | 'Power' | 'Code' | 'View' | 'Help';
  /** The screen it belongs to. Its keys only work there. Without one it works everywhere. */
  readonly screen?: string;
  /** `Ctrl+Shift+Z`, `R`, `?`. The first one is shown. */
  readonly keys?: readonly string[];
  readonly words?: readonly string[];
  readonly icon?: IconName;
  run(): void;
  /** False while it would do nothing. */
  ready?(): boolean;
  /** For something that is on or off. */
  isOn?(): boolean;
  /** Handled by the browser's own copy, cut and paste events, not by us. */
  readonly native?: boolean;
}

/** The key press written like in `Command.keys`. */
export function keyName(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): string {
  const letter = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  // Shift is already part of a character such as `?`.
  const shift = e.shiftKey && (e.key.length > 1 || /[A-Z]/.test(letter));
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${shift ? 'Shift+' : ''}${letter}`;
}

export class Commands {
  private readonly all = new Map<string, Command>();
  /** Something changed that may switch commands on or off. */
  readonly refreshed = new Signal();
  /** The screen in front. */
  screen = '';

  add(...commands: Command[]): void {
    for (const c of commands) this.all.set(c.id, c);
  }

  /** Commands of one screen. */
  addFor(screen: string, ...commands: Omit<Command, 'screen'>[]): void {
    this.add(...commands.map((c) => ({ ...c, screen })));
  }

  get list(): readonly Command[] {
    return [...this.all.values()];
  }

  get(id: string): Command {
    const command = this.all.get(id);
    if (!command) throw new Error(`No command ${id}`);
    return command;
  }

  run(id: string): void {
    const command = this.get(id);
    if (command.ready?.() ?? true) command.run();
  }

  /** Does the command that belongs to a key press. */
  key(e: KeyboardEvent): void {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    const name = keyName(e);
    // In a field, letters and undo belong to the field. File and palette keys and the F keys still work.
    if (isTyping(e.target) && (!/^(Ctrl\+|(Shift\+)?F\d)/.test(name) || /^Ctrl\+(Shift\+)?[ACVXYZ]$/.test(name))) return;
    const fits = this.list.filter((c) => !c.native && c.keys?.includes(name) && (c.screen === undefined || c.screen === this.screen));
    if (!fits.length) return;
    e.preventDefault();
    // A key can mean two things at different times (F5: go on while a program is stopped, run otherwise). The first that is ready is done.
    fits.find((c) => c.ready?.() ?? true)?.run();
  }

  /** A button for a command that switches itself on and off. */
  button(id: string, options: { label?: string; class?: string; bare?: boolean } = {}): HTMLButtonElement {
    const c = this.get(id);
    const label = options.label ?? c.name;
    const hint = c.keys?.[0] ? `${c.name} (${c.keys[0]})` : c.name;
    const el = h(
      'button',
      { type: 'button', class: options.class ?? 'tool', title: hint, 'data-command': id, 'aria-label': options.bare ? c.name : null, onclick: () => this.run(id) },
      c.icon && icon(c.icon),
      !options.bare && h('span', {}, label),
    );
    const refresh = (): void => {
      // `aria-disabled` and not `disabled`: the button keeps the focus and can still be found.
      attr(el, 'aria-disabled', (c.ready?.() ?? true) ? null : 'true');
      if (c.isOn) attr(el, 'aria-pressed', String(c.isOn()));
    };
    this.refreshed.on(refresh);
    refresh();
    return el;
  }
}

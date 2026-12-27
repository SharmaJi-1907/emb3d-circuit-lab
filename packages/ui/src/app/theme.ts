import { Signal } from '../core/signal.ts';

export type Theme = 'light' | 'dark';
const KEY = 'anu:theme';

/** Fires after the page has the new colours. */
export const themeChanged = new Signal();

export const theme = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function setTheme(next: Theme): void {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Storage can be switched off. Then the choice lasts until the window closes.
  }
  themeChanged.emit();
}

/** The theme chosen last time, or the one the computer uses. */
export function startTheme(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // As above.
  }
  const light = saved ? saved === 'light' : matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
}

export const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

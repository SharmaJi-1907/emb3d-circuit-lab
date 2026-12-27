// The board that a short name means. "Uno" is nearly always the Uno R3, although other boards have the word in their
// name too. A test checks that every name here still is a board of Anu.
import type { Token } from './text.ts';

interface Usual {
  /** The board's id in packages/boards. */
  readonly id: string;
  /** Words right after the name that make it another board, also ones that Anu has no data for. */
  readonly others: readonly string[];
}

export const USUAL: Readonly<Record<string, Usual>> = {
  uno: { id: 'uno', others: ['r4', 'minima', 'rev2', 'q'] },
  nano: { id: 'nano', others: ['33', 'every', 'esp32', 'rp2040', 'r4', 'matter'] },
  esp32: { id: 'esp32-devkit-v1', others: ['s2', 's3', 's31', 'c2', 'c3', 'c5', 'c6', 'c61', 'h2', 'p4', 'cam'] },
  mega: { id: 'mega', others: ['adk', 'pro', 'mini'] },
  pico: { id: 'pico', others: ['w', '2', '2w', '2 w'] },
};

/** The id of the board that these words of a question usually mean, when one of them is such a short name. */
export const usualId = (naming: readonly Token[]): string | undefined => naming.flatMap((t) => (Object.hasOwn(USUAL, t.text) ? [USUAL[t.text]!.id] : []))[0];

/** "Pico 2" or "ESP32-C6": another model than the usual one, when `known` says that no board of Anu has both words. */
export function unknownModel(words: readonly Token[], known: (name: string, model: string) => boolean): { readonly said: string; readonly id: string } | null {
  for (const [name, { id, others }] of Object.entries(USUAL)) {
    for (const model of others) {
      const at = words.findIndex((t, i) => (t.text === name && words[i + 1]?.text === model) || t.text === `${name}-${model}` || t.text === `${name}${model}`);
      if (at >= 0 && !known(name, model)) return { said: `${name} ${model}`, id };
    }
  }
  return null;
}

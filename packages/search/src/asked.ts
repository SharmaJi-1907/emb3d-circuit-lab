// A question that has been read, and the small things every kind of answer needs.
import type { Source } from '@anu/contract';
import { show, unitOf, type Token, type Unit } from './text.ts';
import type { Action, Answer, Known, Topic, Value } from './types.ts';

/** A value from the question with a unit that is certain. */
export interface Given {
  readonly value: number;
  readonly unit: Unit;
  /** As it is shown back: `4.7 kΩ`. */
  readonly text: string;
  /** Its place among the words of the question. */
  readonly at: number;
}

export class Asked {
  /** Every word, also the ones that say nothing. */
  readonly all: readonly Token[];
  /** The words that mean something, in order. */
  readonly words: readonly Token[];
  readonly known: Known;

  constructor(tokens: readonly Token[], known: Known) {
    this.all = tokens;
    this.words = tokens.filter((t) => !t.filler);
    this.known = known;
  }

  has(...concepts: readonly string[]): boolean {
    return this.words.some((t) => t.concept !== undefined && concepts.includes(t.concept));
  }

  /** Whether one of these words was typed, also when it says nothing by itself: "how many". */
  said(...texts: readonly string[]): boolean {
    return this.all.some((t) => texts.includes(t.text));
  }

  /** Whether the question ends in one of these, after its last word that means something: "is the LED on". */
  ends(...texts: readonly string[]): boolean {
    const last = this.all.findLastIndex((t) => !t.filler);
    return this.all.slice(last + 1).some((t) => texts.includes(t.text));
  }

  /** The words that nothing in `allowed` and `also` explains. An answer is only given when there are none. */
  rest(allowed: readonly string[], also: (token: Token, at: number) => boolean = () => false): Token[] {
    return this.words.filter((t, at) => !(t.concept !== undefined && allowed.includes(t.concept)) && !also(t, at));
  }

  /** The values with a unit. */
  get given(): Given[] {
    return this.words.flatMap((t, at): Given[] => {
      const unit = t.quantity && !t.quantity.bare && !t.quantity.doubt ? unitOf(t.quantity) : null;
      return unit ? [{ value: t.quantity!.value, unit, text: show(t.quantity!.value, unit), at }] : [];
    });
  }

  /** Numbers that cannot be used: no unit, or a unit that is in doubt. */
  get unclear(): Token[] {
    return this.words.filter((t) => t.quantity && (t.quantity.doubt !== undefined || (!t.quantity.bare && unitOf(t.quantity) === null)));
  }

  get bare(): Token[] {
    return this.words.filter((t) => t.quantity?.bare);
  }
}

interface Parts {
  readonly title: string;
  readonly text: string;
  readonly values?: readonly Value[];
  readonly steps?: readonly string[];
  readonly sources?: readonly Source[];
  readonly actions?: readonly Action[];
  readonly related?: readonly string[];
}

const make = (status: Answer['status'], topic: Topic, p: Parts): Answer => ({
  status,
  topic,
  title: p.title,
  text: p.text,
  values: p.values ?? [],
  steps: p.steps ?? [],
  sources: unique(p.sources ?? []),
  actions: p.actions ?? [],
  related: p.related ?? [],
});

export const answer = (topic: Topic, parts: Parts & { readonly sources: readonly Source[] }): Answer => make('answer', topic, parts);

/** Understood, but it cannot be worked out from what was given. */
export const cannot = (topic: Topic, parts: Parts): Answer => make('cannot', topic, parts);

export const value = (id: string, name: string, number: number, unit: string): Value => ({ id, name, text: show(number, unit), number, unit });

export const fact = (id: string, name: string, text: string): Value => ({ id, name, text });

/** The same source is named once. */
function unique(sources: readonly Source[]): Source[] {
  const seen = new Set<string>();
  return sources.filter((s) => {
    const key = `${s.for}\n${s.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** What to say about a number that cannot be used as written. */
export function unclearText(tokens: readonly Token[]): string {
  const doubt = tokens.find((t) => t.quantity?.doubt)?.quantity?.doubt;
  if (doubt) return doubt;
  return `${tokens.map((t) => t.raw).join(' and ')} has no unit, so it could mean more than one thing. Write the unit too, such as ${tokens[0]?.raw}A, ${tokens[0]?.raw}s or ${tokens[0]?.raw}H.`;
}

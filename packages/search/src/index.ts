// Exact answers from Anu's own data, each with its source. No model, no network: a question is read word by word,
// and it is answered only when every word in it is understood. Otherwise the answer is "I don't have data on this".
import { Asked, cannot } from './asked.ts';
import { boardAnswer, boardWords } from './boards.ts';
import { circuitAnswer, codeAnswer, faultAnswer } from './circuit.ts';
import { aboutAnswer, helpWords, howAnswer, unknownAnswer } from './help.ts';
import { partAnswer, partWords } from './parts.ts';
import { SUMS } from './sums.ts';
import { MAX_QUESTION, wordsIn } from './text.ts';
import type { Answer, Known } from './types.ts';
import { isFiller, understand } from './words.ts';

export type { Action, Answer, Known, KnownCommand, KnownExample, LiveValues, Topic, Value } from './types.ts';
export { MAX_QUESTION } from './text.ts';
export { GUIDE_COMMANDS, starters } from './help.ts';

/** The kinds of answer, in the order they are tried. The first one that explains every word answers. */
const KINDS: readonly ((asked: Asked) => Answer | null)[] = [aboutAnswer, codeAnswer, ...SUMS, faultAnswer, circuitAnswer, boardAnswer, partAnswer, howAnswer];

/** The words of the data in use now. Only these, and the words Anu knows by itself, are used to mend a spelling mistake. */
function namesOf(known: Known): Set<string> {
  const names = new Set<string>();
  const add = (words: Iterable<string>): void => {
    for (const word of words) if (!isFiller(word)) names.add(word);
  };
  add(partWords(known.parts));
  add(boardWords(known));
  add(helpWords(known));
  for (const example of known.examples ?? []) add(wordsIn(example.name));
  return names;
}

/**
 * Answers a question from what is known now. It never guesses: without data it says so, and names questions it can
 * answer. It changes nothing and reads nothing but its two arguments.
 */
export function ask(question: string, known: Known): Answer {
  // The length is checked before anything is read, so a very long text costs nothing.
  if (question.length > MAX_QUESTION) {
    return cannot('none', { title: 'The question is too long', text: `Please ask a shorter question: ${MAX_QUESTION} letters at most. One question at a time works best.` });
  }
  const asked = new Asked(understand(question, namesOf(known)), known);
  if (!asked.all.length) return cannot('none', { title: 'Ask a question', text: 'Type a question, for example “What resistor for a red LED on 5 V?”' });
  for (const kind of KINDS) {
    const found = kind(asked);
    if (found) return found;
  }
  return unknownAnswer(asked);
}

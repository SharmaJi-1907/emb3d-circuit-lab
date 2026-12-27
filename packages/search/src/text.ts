// Reading a question: its words, and values as people write them (4k7, 100n, 20mA, 220E, 5 volts). And writing values.
// Everything is read letter by letter or with patterns on one short word, so a long input can never make it slow.

/** Longer questions are not read at all. */
export const MAX_QUESTION = 300;
/** A longer word is nothing we know. */
const MAX_WORD = 32;

export type Unit = 'V' | 'A' | 'Ω' | 'F' | 'H' | 'Hz' | 'W' | 's' | '%';

interface Quantity {
  readonly value: number;
  readonly unit: Unit | null;
  /** What a value without a unit is by custom: 4k7 marks a resistor, 100n a capacitor. */
  readonly likely: Unit | null;
  /** No prefix and no unit: 13, 555. */
  readonly bare: boolean;
  /** Why it cannot be used as it is written. */
  readonly doubt?: string;
}

export interface Token {
  /** In small letters, without hyphens. */
  text: string;
  /** As it was typed. */
  raw: string;
  quantity?: Quantity;
  /** What the word stands for: see words.ts. */
  concept?: string;
  filler: boolean;
}

const POWERS: Readonly<Record<string, number>> = { p: -12, P: -12, n: -9, N: -9, u: -6, U: -6, 'µ': -6, 'μ': -6, m: -3, k: 3, K: 3, M: 6, G: 9 };
const WORD_POWERS: readonly (readonly [string, number])[] = [['kilo', 3], ['mega', 6], ['meg', 6], ['giga', 9], ['milli', -3], ['micro', -6], ['nano', -9], ['pico', -12]];
const UNITS: Readonly<Record<string, Unit>> = {
  v: 'V', volt: 'V', volts: 'V',
  a: 'A', amp: 'A', amps: 'A', ampere: 'A', amperes: 'A',
  ohm: 'Ω', ohms: 'Ω', 'ω': 'Ω', r: 'Ω', e: 'Ω',
  f: 'F', farad: 'F', farads: 'F',
  h: 'H', henry: 'H', henries: 'H', henrys: 'H',
  hz: 'Hz', hertz: 'Hz',
  w: 'W', watt: 'W', watts: 'W',
  s: 's', sec: 's', secs: 's', second: 's', seconds: 's',
  '%': '%', percent: '%',
};
/** Written on Indian capacitors and in Indian shops: mfd is microfarad. */
const SPECIAL: Readonly<Record<string, readonly [power: number, unit: Unit | null]>> = { mfd: [-6, 'F'], mfds: [-6, 'F'], kohm: [3, 'Ω'], kohms: [3, 'Ω'] };

interface Scale {
  readonly power: number;
  readonly unit: Unit | null;
  /** The prefix letter as typed, when there is one. */
  readonly letter?: string;
}

/** `kΩ`, `mA`, `ohm`, `k`, `microfarad`: what stands behind a number. */
function scaleOf(text: string): Scale | null {
  const lower = text.toLowerCase();
  if (!lower || lower.length > 14) return null;
  const special = SPECIAL[lower];
  if (special) return { power: special[0], unit: special[1] };
  const plain = UNITS[lower];
  if (plain) return { power: 0, unit: plain };
  for (const [word, power] of WORD_POWERS) {
    if (!lower.startsWith(word)) continue;
    const rest = lower.slice(word.length);
    if (!rest) return { power, unit: null };
    const unit = UNITS[rest];
    // `milliamps`, but not `millie`: one letter after a whole word is no unit.
    if (unit && rest.length > 1) return { power, unit };
  }
  const letter = text[0]!;
  const power = POWERS[letter];
  if (power === undefined) return null;
  if (text.length === 1) return { power, unit: null, letter };
  const unit = UNITS[lower.slice(1)];
  return unit ? { power, unit, letter } : null;
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';

/** Built as text, so that 100n is exactly 1e-7. */
const scaled = (digits: string, power: number): number => Number(`${digits}e${power}`);

const likelyOf = (power: number): Unit | null => (power >= 3 ? 'Ω' : power <= -6 ? 'F' : null);

/** What is wrong with a prefix that is right by the book but almost never meant. */
function doubtOf(number: string, scale: Scale): string | undefined {
  const { letter, unit } = scale;
  if (letter === 'M' && (unit === 'A' || unit === 'F' || unit === 'H' || unit === 's')) return `${number}M${unit}: a capital M means mega, a million. For milli write a small m: ${number}m${unit}.`;
  if (letter === 'm' && unit === 'Hz') return `${number}mHz: a small m means milli, a thousandth. For megahertz write a capital M: ${number}MHz.`;
  return undefined;
}

/** Reads one word as a value. Null when it is none. */
function quantityOf(word: string): Quantity | null {
  let s = word;
  let sign = '';
  if ((s[0] === '-' || s[0] === '+') && (isDigit(s[1]) || s[1] === '.')) {
    sign = s[0] === '-' ? '-' : '';
    s = s.slice(1);
  }
  let i = 0;
  while (isDigit(s[i])) i++;
  let digits = s.slice(0, i);
  let point = false;
  if (s[i] === '.' && isDigit(s[i + 1])) {
    let j = i + 1;
    while (isDigit(s[j])) j++;
    digits = `${digits || '0'}.${s.slice(i + 1, j)}`;
    i = j;
    point = true;
  }
  if (!digits || digits.length > 15) return null;
  const rest = s.slice(i);
  const number = sign + digits;
  if (!rest) return { value: Number(number), unit: null, likely: null, bare: true };

  // 4k7, 2M2, 4R7, 3V3: the letter stands where the point would be. Part numbers such as 1N4148 have more digits behind it.
  const letter = rest[0]!;
  if (!point && isDigit(rest[1])) {
    let k = 1;
    while (isDigit(rest[k])) k++;
    const behind = rest.slice(1, k);
    const tail = rest.slice(k);
    if (behind.length > 2 || digits.length > 3) return null;
    const middle = `${number}.${behind}`;
    if (letter === 'e' || letter === 'E') {
      return tail ? null : { value: NaN, unit: null, likely: null, bare: false, doubt: `${word} can mean ${middle} Ω or ${number} × 10^${behind}. Write it as ${middle} ohm, or with k or M.` };
    }
    if (letter === 'R' || letter === 'r') return tail ? null : { value: Number(middle), unit: 'Ω', likely: null, bare: false };
    if (letter === 'V' || letter === 'v') return tail ? null : { value: Number(middle), unit: 'V', likely: null, bare: false };
    const power = POWERS[letter];
    if (power === undefined) return null;
    const unit = tail ? UNITS[tail.toLowerCase()] : null;
    if (unit === undefined) return null;
    return { value: scaled(middle, power), unit, likely: unit ? null : likelyOf(power), bare: false };
  }

  const scale = scaleOf(rest);
  if (!scale) return null;
  const doubt = doubtOf(number, scale);
  return { value: scaled(number, scale.power), unit: scale.unit, likely: scale.unit ? null : likelyOf(scale.power), bare: false, ...(doubt ? { doubt } : {}) };
}

/** Units that may stand as a word of their own behind a number: `5 volts`, `10 k`, `0.5 A`. A small letter alone could be a word. */
const ALONE = new Set(['v', 'w', 'k', '%', 'ω', 'V', 'W', 'K', 'A', 'F', 'H', 'Ω']);
/** Hindi and English words that only look like a unit. */
const NOT_UNITS = new Set(['ka', 'ke', 'me', 'pe', 'na', 'ne', 'us', 'pa', 'ks', 'ps', 'ns']);

function wordScale(raw: string): Scale | null {
  const lower = raw.toLowerCase();
  if (NOT_UNITS.has(lower) || (raw.length === 1 && !ALONE.has(raw))) return null;
  const scale = scaleOf(raw);
  // E and R mean ohms only when they are written onto the number: 220E.
  if (scale?.letter && lower.length === 2 && (lower.endsWith('e') || lower.endsWith('r'))) return null;
  return scale;
}

const isWordChar = (c: string): boolean => /[\p{L}\p{N}]/u.test(c);

/** The words of a question, as typed. Marks between them are dropped. */
function wordsOf(question: string): string[] {
  const words: string[] = [];
  let word = '';
  const end = (): void => {
    if (word) words.push(word);
    word = '';
  };
  const text = question.normalize('NFKC').replace(/[\u2212\u2013]/g, '-');
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const [before, after] = [text[i - 1], text[i + 1]];
    if (isWordChar(c)) word += c;
    else if (c === '%') {
      // 5% is one value. A % that stands alone is a unit for the number before it.
      if (word && isDigit(word.at(-1))) word += c;
      else {
        end();
        words.push(c);
      }
    } else if ((c === '.' || c === ',') && isDigit(before) && isDigit(after)) word += c;
    else if (c === '.' && !word && isDigit(after)) word += c;
    else if (c === "'" || c === '\u2019' || c === '~') continue;
    else if (c === '-' && word && after !== undefined && isWordChar(after)) {
      // 5-volt is two words, op-amp is one.
      if (isDigit(before) || isDigit(after)) end();
    } else if ((c === '-' || c === '+') && !word && (isDigit(after) || after === '.') && (before === undefined || !isWordChar(before))) word += c;
    else if ((c === '-' || c === '+') && word && (after === undefined || !isWordChar(after))) {
      // The pins IN1− and V+ of a chip.
      word += c;
      end();
    } else end();
  }
  end();
  return words;
}

/** Splits a question into words and values. */
export function read(question: string): Token[] {
  const words = wordsOf(question);
  const tokens: Token[] = [];
  for (let i = 0; i < words.length; i++) {
    const raw = words[i]!;
    const token: Token = { text: raw.toLowerCase(), raw, filler: false };
    tokens.push(token);
    if (raw.length > MAX_WORD) continue;
    const quantity = quantityOf(raw);
    if (!quantity) continue;
    token.quantity = quantity;
    if (!quantity.bare) continue;
    // A unit as the next word, or a prefix and then a unit: 10 kilo ohm.
    const [next, afterNext] = [words[i + 1], words[i + 2]];
    const scale = next === undefined ? null : wordScale(next);
    if (!scale) continue;
    const unit = scale.unit === null && afterNext !== undefined && afterNext.length > 1 ? UNITS[afterNext.toLowerCase()] : undefined;
    const used = unit ? 2 : 1;
    const doubt = unit ? undefined : doubtOf(raw, scale);
    token.quantity = { value: scaled(raw, scale.power), unit: unit ?? scale.unit, likely: unit || scale.unit ? null : likelyOf(scale.power), bare: false, ...(doubt ? { doubt } : {}) };
    token.raw = words.slice(i, i + used + 1).join(' ');
    token.text = token.raw.toLowerCase();
    i += used;
  }
  return tokens;
}

/** The unit a value has, or has by custom. */
export const unitOf = (q: Quantity): Unit | null => q.unit ?? q.likely;

const PREFIXES: readonly (readonly [power: number, letter: string])[] = [[9, 'G'], [6, 'M'], [3, 'k'], [0, ''], [-3, 'm'], [-6, 'µ'], [-9, 'n'], [-12, 'p']];

/** A number with at most `digits` digits that count, without zeros at its end. */
export function short(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '?';
  const rounded = Number(value.toPrecision(digits));
  const size = Math.abs(rounded);
  const text = size !== 0 && (size < 1e-6 || size >= 1e15) ? rounded.toExponential() : rounded.toFixed(Math.max(0, Math.min(12, digits - 1 - Math.floor(Math.log10(size || 1))))).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return text.replace('-', '\u2212');
}

/** For reading: `4.7 kΩ`, `15.32 mA`, `52.38 %`. */
export function show(value: number, unit: string, digits = 4): string {
  if (!Number.isFinite(value)) return '?';
  if (unit === '' || unit === '%') return unit ? `${short(value, digits)} %` : short(value, digits);
  if (value === 0) return `0 ${unit}`;
  const size = Math.abs(value);
  let at = PREFIXES.findIndex(([power]) => size >= 10 ** power);
  if (at < 0) at = PREFIXES.length - 1;
  // 999.96 shown with four digits is 1000: then the next prefix up reads better.
  if (at > 0 && Math.abs(Number((value / 10 ** PREFIXES[at]![0]).toPrecision(digits))) >= 1000) at--;
  const [power, letter] = PREFIXES[at]!;
  return `${short(value / 10 ** power, digits)} ${letter}${unit}`;
}

export const listWords = (items: readonly string[], last = 'and'): string => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`);

/** "An LED", "an LM358", "a 555 timer": by how the name is said. */
export const article = (name: string): string => (/^[aeiou]/i.test(name) || /^(LED|LM|IR)/.test(name) ? 'an' : 'a');

export const capital = (text: string): string => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

/** The words of a piece of our own data, in small letters. */
export function wordsIn(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const c of text.toLowerCase()) {
    if (isWordChar(c) || ((c === '+' || c === '-') && word)) word += c;
    else if (word) {
      words.push(word);
      word = '';
    }
  }
  if (word) words.push(word);
  return words.map((w) => w.replace(/[+-]+$/, '') || w);
}

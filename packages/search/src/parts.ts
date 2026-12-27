// Questions about a part: what it is, its pins, its limits, and how far its model is checked. Everything comes from the
// part's own data and is shown with the source that is written there.
import type { PartDef, Source, Trust } from '@anu/contract';
import { answer, cannot, fact, type Asked } from './asked.ts';
import { LED_SOURCE, LED_VOLTS } from './sums.ts';
import { article, capital, listWords, read, show, unitOf, wordsIn, type Token, type Unit } from './text.ts';
import type { Action, Answer, Known, Value } from './types.ts';
import { usualId } from './usual-boards.ts';
import { isFiller } from './words.ts';

/** Other names that mean exactly one of our parts, or one kind of them. Loose search words are not names. */
export const ALIASES: Readonly<Record<string, readonly string[]>> = {
  pot: ['potentiometer'],
  cap: ['capacitor'],
  opamp: ['lm358', 'mcp6002', 'tl072', 'lm741'],
  coil: ['inductor'],
  cell: ['battery', 'battery-aa'],
  gnd: ['ground'],
  earth: ['ground'],
  bjt: ['2n3904', '2n3906', '2n2222'],
  fet: ['irlz44n', 'irf520', '2n7000', 'irf9540'],
  nmos: ['irlz44n', 'irf520', '2n7000'],
  pmos: ['irf9540'],
  ne555: ['555'],
  lm555: ['555'],
  l7805: ['7805'],
  lm7805: ['7805'],
  '1n4728': ['zener-3v3'],
  '1n4733': ['zener-5v1'],
  '1n4742': ['zener-12v'],
  pn2222a: ['2n2222'],
  irf9540n: ['irf9540'],
  andgate: ['74hc08'],
  orgate: ['74hc32'],
  notgate: ['74hc04'],
  segment: ['seven-segment'],
  '7seg': ['seven-segment'],
  polarised: ['capacitor-polarised'],
  polarized: ['capacitor-polarised'],
  pushbutton: ['push-button'],
  multimeter: ['voltmeter', 'ammeter'],
};
/** Words in a name that do not say what the part is. */
const PLAIN = new Set(['v1', 'four', 'six', 'eight', 'double', 'active', 'small', 'v', 'a', 'the', 'of', 'and', 'or', 'to', 'in', 'with', 'pin', 'pins', 'i2c', 'ω', 'kω', 'positions', 'contacts', 'resistors', 'coil', 'stays']);

const TRUST: Readonly<Record<Trust, string>> = {
  'model-only': 'Model only: it follows a calculation with typical values. Nobody has compared it with a real part, so use its numbers as a guide.',
  checked: 'Checked: its behaviour was checked against a formula or a trusted simulator.',
  'compared-with-real-part': 'Compared with a real part: its behaviour was measured on a real part and matches.',
};
const CATEGORIES: Readonly<Record<PartDef['category'], string>> = { power: 'Power', basic: 'Basic parts', diode: 'Diodes', transistor: 'Transistors', switch: 'Switches', logic: 'Logic chips', chip: 'Other chips', display: 'Displays', sensor: 'Sensors', motor: 'Motors and drivers', board: 'Boards', output: 'Outputs and meters' };
const LIST: Source = { for: 'which parts there are, and what each one does', title: "Anu's parts list" };

/** One thing we know about a part, with where it comes from. */
interface Fact {
  readonly kind: 'About' | 'From its source' | 'Pin' | 'Setting';
  readonly text: string;
  readonly source: Source;
  readonly words: ReadonlySet<string>;
  readonly units: ReadonlySet<Unit>;
  /** The kinds of value it gives a highest value for: "up to 1.5 A" is one for amps, "7 V or more" is none. */
  readonly most: ReadonlySet<Unit>;
  /** It says how much the part can take. */
  readonly limit: boolean;
  /** The part's data lists it among the limits. */
  readonly hard?: true;
}

interface PartIndex {
  /** Type, name words and other exact names: which parts each one means, and how strongly (3: its type). */
  readonly named: ReadonlyMap<string, readonly { readonly def: PartDef; readonly weight: number }[]>;
  /** Search words. Good for "did you mean", never for an answer. */
  readonly loose: ReadonlyMap<string, readonly PartDef[]>;
  readonly nameWords: ReadonlyMap<PartDef, ReadonlySet<string>>;
  readonly facts: ReadonlyMap<PartDef, readonly Fact[]>;
}

const plain = (word: string): string => word.replaceAll('-', '');
/** One of them: "resistors" is a resistor, and "batteries" a battery. */
export const single = (word: string): string => (word.length > 4 && word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

/** Words that make the value before them a highest value: "16 V at most", "55 V limit". */
const MOST_AFTER = [['at', 'most'], ['at', 'the', 'very', 'most'], ['or', 'less'], ['max'], ['maximum']];
/** And the ones that do it for the value after them: "up to 1 A". */
const MOST_BEFORE = [['up', 'to'], ['at', 'or', 'below'], ['max'], ['maximum'], ['most']];

/**
 * The values in a text, and which kinds of them are a highest value. A value is one when the words beside it say so,
 * when it ends a range ("4.5 to 16 V"), or when it stands in a list that ends in "limit" ("200 mA and 625 mW limits").
 */
function valuesIn(text: string): { readonly units: Set<Unit>; readonly most: Set<Unit> } {
  const tokens = read(text);
  const units = new Set<Unit>();
  const most = new Set<Unit>();
  const said = (at: number, words: readonly string[]): boolean => words.every((w, k) => tokens[at + k]?.text === w);
  tokens.forEach((token, i) => {
    const q = token.quantity;
    if (!q || q.bare || !q.unit) return;
    units.add(q.unit);
    let end = i + 1;
    while (tokens[end] !== undefined && (tokens[end]!.text === 'and' || tokens[end]!.quantity)) end++;
    const listed = tokens[end]?.text === 'limit' || tokens[end]?.text === 'limits';
    const range = tokens[i - 1]?.text === 'to' && tokens[i - 2]?.quantity !== undefined;
    if (listed || range || MOST_AFTER.some((w) => said(i + 1, w)) || MOST_BEFORE.some((w) => said(i - w.length, w))) most.add(q.unit);
  });
  return { units, most };
}

/** `measured` is the part of the text that holds its values, when the rest could be read as one: the pin "1A" of a gate. */
function factOf(kind: Fact['kind'], text: string, source: Source, mayLimit = true, measured = text): Fact {
  const { units, most } = valuesIn(measured);
  // "Limits current" says what a resistor does, not what it can take.
  const limit = mayLimit && (most.size > 0 || /\blimits?\b(?! current)/i.test(text));
  return { kind, text, source, words: new Set(wordsIn(text).flatMap((w) => [w, single(w)])), units, most: mayLimit ? most : new Set(), limit };
}

function factsOf(def: PartDef): Fact[] {
  const own: Source = { for: `what the ${def.name} is and does`, title: "Anu's parts list" };
  const pinSource = def.sources.find((s) => /\bpins?\b/.test(s.for)) ?? def.sources[0] ?? own;
  const facts = [factOf('About', def.about, own), ...def.sources.map((s) => factOf('From its source', capital(s.for), s))];
  for (const { name, value, source, group } of def.facts ?? []) {
    const line = factOf('From its source', `${name}: ${value}`, def.sources[source] ?? own);
    // Every value under the heading "limits" is one that must not be passed.
    facts.push(group === 'limits' ? { ...line, limit: true, most: line.units, hard: true } : line);
  }
  for (const pin of def.pins) if (pin.name.includes('(')) facts.push(factOf('Pin', `Pin ${pin.name}`, pinSource, true, pin.name.slice(pin.name.indexOf('('))));
  for (const prop of def.props) {
    if (prop.kind === 'number') facts.push(factOf('Setting', `${prop.label}: from ${show(prop.min, prop.unit)} to ${show(prop.max, prop.unit)} in Anu, ${show(prop.default, prop.unit)} when new`, { for: `the range of “${prop.label}”`, title: "Anu's parts list" }));
  }
  const colours = def.type === 'led' ? def.props.find((p) => p.key === 'colour') : undefined;
  if (colours?.kind === 'choice') {
    for (const { value } of colours.options) {
      const volts = LED_VOLTS[value];
      if (volts !== undefined) facts.push(factOf('From its source', `Forward voltage of a ${value} LED: it starts to conduct at ${show(volts, 'V')} in Anu's simulator, and has 0.1 to 0.2 V more at normal currents`, LED_SOURCE, false));
    }
  }
  return facts;
}

const cache = new WeakMap<readonly PartDef[], PartIndex>();

export function indexOf(parts: readonly PartDef[]): PartIndex {
  const made = cache.get(parts);
  if (made) return made;
  const named = new Map<string, { def: PartDef; weight: number }[]>();
  const loose = new Map<string, PartDef[]>();
  const nameWords = new Map<PartDef, Set<string>>();
  const add = (word: string, def: PartDef, weight: number): void => {
    const list = named.get(word) ?? [];
    const old = list.find((n) => n.def === def);
    if (old) old.weight = Math.max(old.weight, weight);
    else list.push({ def, weight });
    named.set(word, list);
  };
  for (const def of parts) {
    const type = def.type.toLowerCase();
    add(type, def, 3);
    add(plain(type), def, 3);
    const words = new Set<string>();
    for (const written of wordsIn(def.name)) {
      const word = plain(written);
      // A word that a question does not hear, such as the DC of "DC motor", cannot be missed in it either.
      if (PLAIN.has(word) || isFiller(word) || (/^\d+$/.test(word) && word !== type)) continue;
      words.add(single(word));
      // "ESP32-S3-DevKitC-1" is read as four words in a question.
      const pieces = def.board === undefined ? [] : written.split('-').filter((piece) => /[a-z]/.test(piece));
      for (const form of [written, word, single(word), ...pieces]) add(form, def, word === type ? 3 : 1);
    }
    nameWords.set(def, words);
    for (const word of def.words.flatMap((w) => wordsIn(w).map(plain))) loose.set(word, [...(loose.get(word) ?? []), def]);
  }
  for (const [word, types] of Object.entries(ALIASES)) for (const def of parts) if (types.includes(def.type)) add(word, def, 2);
  const index: PartIndex = { named, loose, nameWords, facts: new Map(parts.map((def) => [def, factsOf(def)])) };
  cache.set(parts, index);
  return index;
}

/** A name without what is in brackets after it. */
export const plainName = (name: string): string => (name.includes(' (') ? name.slice(0, name.indexOf(' (')) : name);

/** A part's name as it can be asked for: only its first name ("Battery / DC supply" is the battery), and without what is in brackets. */
export function nameToAsk(def: PartDef): string {
  const name = plainName(def.name).split(' / ')[0]!;
  // "the resistor", but "the LED" and "the Arduino Uno".
  return def.category !== 'board' && /^[A-Z][a-z]+( |$)/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
}


interface Subject {
  readonly defs: readonly PartDef[];
  /** Every part the words fit: "capacitor" is also the electrolytic one. For counting the parts of a kind. */
  readonly wide: readonly PartDef[];
  /** The words of the question that name it. */
  readonly tokens: readonly Token[];
}

/** Whether a word of a question is in the name of a part, also a value or a small word: "Zener diode 5.1 V", "LM358 double op-amp". */
function nameHas(def: PartDef): (token: Token) => boolean {
  const own = read(def.name);
  return (t) => own.some((n) => (t.quantity && n.quantity ? n.quantity.value === t.quantity.value && unitOf(n.quantity) === unitOf(t.quantity) : !t.quantity && !n.quantity && n.text === t.text));
}

/** The part or the kind of part a question is about. Null when it names none, or two that do not go together. */
export function subjectOf(asked: Asked, index: PartIndex): Subject | null {
  const naming = asked.words.flatMap((token) => {
    const found = index.named.get(token.text) ?? index.named.get(single(token.text));
    return found ? [{ token, found }] : [];
  });
  if (!naming.length) return null;
  let defs = naming[0]!.found.map((n) => n.def);
  for (const { found } of naming.slice(1)) defs = defs.filter((def) => found.some((n) => n.def === def));
  let tokens = naming.map((n) => n.token);
  if (!defs.length) {
    // "the supply of the 555": the word that is a part's own type says which part, the other is about it.
    const weight = (n: (typeof naming)[number]): number => Math.max(...n.found.map((f) => f.weight));
    const strongest = Math.max(...naming.map(weight));
    const strong = naming.filter((n) => weight(n) === strongest);
    if (strong.length !== 1) return null;
    defs = strong[0]!.found.map((n) => n.def);
    tokens = [strong[0]!.token];
  }
  const wide = defs;
  if (defs.length > 1) {
    // "capacitor" is the Capacitor, although the Electrolytic capacitor has the word in its name too.
    const asked_ = new Set(tokens.map((t) => single(plain(t.text))));
    const exact = defs.filter((def) => {
      const words = index.nameWords.get(def)!;
      return (words.size === asked_.size && [...asked_].every((w) => words.has(w))) || tokens.some((t) => t.text === def.type || single(t.text) === def.type);
    });
    if (exact.length === 1) defs = exact;
    // A value or a small word tells one of a kind from the others: the Zener diode of 5.1 V, the LCD with I2C, the Pico 2.
    // "Pins" is what is asked for.
    const fits = new Map(defs.map((def) => [def, nameHas(def)]));
    const telling = asked.words.filter((t) => !tokens.includes(t) && t.concept !== 'pins' && (t.quantity || [...fits.values()].some((fit) => fit(t))));
    const told = telling.length ? defs.filter((def) => telling.every(fits.get(def)!)) : [];
    if (told.length) defs = told;
    // "Uno" is the Uno R3, although the Uno R4 has the word in its name too. And "Pico 2" is not the Pico 2 W.
    const [usual, words] = [usualId(tokens), (def: PartDef): string[] => wordsIn(def.name)];
    const board = defs.every((def) => def.board !== undefined) && (defs.find((def) => def.board === usual) ?? defs.find((def) => defs.every((o) => words(def).every((w) => words(o).includes(w)))));
    if (board) defs = [board];
  }
  return { defs, wide, tokens };
}

const KINDS: Readonly<Record<string, Unit>> = { current: 'A', voltage: 'V', power: 'W', resistance: 'Ω', frequency: 'Hz' };
/** Words that ask for nothing in particular about a part. */
const OVERVIEW = ['works', 'mean', 'part', 'how'];

function actionsFor(def: PartDef, known: Known): Action[] {
  const inCircuit = [...(known.circuit?.parts.values() ?? [])].filter((p) => p.type === def.type);
  return [
    ...(inCircuit.length ? [{ do: 'show', parts: inCircuit.map((p) => p.id), label: `Show ${listWords(inCircuit.slice(0, 4).map((p) => p.label))} in your circuit` } as const] : []),
    { do: 'place', type: def.type, label: `Put ${article(def.name)} ${def.name} on the circuit` },
    ...(known.examples ?? [])
      .filter((x) => x.types.includes(def.type))
      .slice(0, 2)
      .map((x) => ({ do: 'example', id: x.id, label: `Open the example “${x.name}”` }) as const),
  ];
}

const shortPin = (name: string): string => plainName(name).replace(/^\d+: /, '');

function overview(def: PartDef, index: PartIndex, known: Known): Answer {
  const limits = index.facts.get(def)!.some((f) => f.limit && f.kind !== 'Setting');
  const values: Value[] = [
    fact('pins', def.pins.length === 1 ? 'Pin' : `${def.pins.length} pins`, def.pins.map((p) => shortPin(p.name)).join(', ')),
    ...def.props.map((prop) =>
      fact(
        `prop-${prop.key}`,
        prop.label,
        prop.kind === 'number' ? `${show(prop.default, prop.unit)} when new. Anu takes ${show(prop.min, prop.unit)} to ${show(prop.max, prop.unit)}` : prop.kind === 'choice' ? listWords(prop.options.map((o) => o.label), 'or') : 'On or off',
      ),
    ),
    fact('trust', 'How sure are we?', TRUST[def.trust]),
  ];
  return answer('part', {
    title: def.name,
    text: def.about,
    values,
    sources: def.sources.length ? def.sources : [LIST],
    actions: actionsFor(def, known),
    related: [`Pins of the ${nameToAsk(def)}`, ...(limits ? [`Limits of the ${nameToAsk(def)}`] : [])],
  });
}

function listOf(defs: readonly PartDef[], title: string, text: string, all: boolean): Answer {
  const values = all
    ? (Object.keys(CATEGORIES) as PartDef['category'][]).flatMap((category) => {
        const names = defs.filter((d) => d.category === category).map((d) => d.name);
        return names.length ? [fact(`category-${category}`, CATEGORIES[category], names.join(', '))] : [];
      })
    : defs.map((d) => fact(`part-${d.type}`, d.name, d.about));
  return answer('part', { title, text, values, sources: all ? [LIST] : [LIST, ...defs.flatMap((d) => d.sources)], related: defs.slice(0, 3).map((d) => `What is the ${nameToAsk(d)}?`) });
}

export function partAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  const index = indexOf(known.parts);
  const subject = subjectOf(asked, index);
  if (!subject) {
    if (!asked.has('part') || !asked.has('all', 'anu', 'you') || asked.rest(['part', 'all', 'anu', 'you', 'answer']).length) return null;
    if (!known.parts.length) return cannot('part', { title: 'Parts in Anu', text: 'This Anu has no parts list.' });
    return listOf(known.parts, 'Parts in Anu', `Anu has ${known.parts.length} parts. Ask about any of them by its name.`, true);
  }
  const { defs } = subject;
  const fits = defs.map(nameHas);
  const inName = (t: Token): boolean => fits.every((fit) => fit(t));
  const others = asked.words.filter((t) => !subject.tokens.includes(t) && !inName(t));
  if (others.some((t) => t.quantity && !t.quantity.bare)) return null;
  const about = others.filter((t) => !(t.concept !== undefined && OVERVIEW.includes(t.concept)));
  const which = (): Answer => {
    const names = defs.map((d) => d.name);
    return cannot('part', { title: 'Which part?', text: `Anu has ${defs.length} of these: ${listWords(names)}. Ask about one of them.`, related: defs.slice(0, 4).map((d) => `What is the ${nameToAsk(d)}?`) });
  };

  if (!about.length) {
    // "How many resistors do I need" asks for a number that Anu does not have. What a resistor is does not answer it.
    if (asked.said('howmany', 'kitne')) return null;
    if (defs.length === 1) return overview(defs[0]!, index, known);
    return listOf(defs, `${defs.length} parts`, `Anu has ${defs.length} of these: ${listWords(defs.map((d) => d.name))}.`, false);
  }

  const concepts = new Set(about.map((t) => t.concept));
  const asksKind = Object.keys(KINDS).some((k) => concepts.has(k));

  // How far the model is checked.
  if (concepts.has('trust') && about.every((t) => t.concept === 'trust')) {
    if (defs.length > 1) return which();
    const def = defs[0]!;
    return answer('part', {
      title: `${def.name}: how sure are we?`,
      text: TRUST[def.trust],
      values: [fact('trust', 'How sure are we?', TRUST[def.trust])],
      sources: [{ for: 'how far each part is checked', title: "Anu's parts list" }, ...def.sources],
      actions: actionsFor(def, known),
    });
  }

  // A board with data of its own has its pins there. What is written beside the pins of the part is only a summary.
  const hasBoard = (def: PartDef): boolean => def.board !== undefined && known.boards.some((b) => b.id === def.board);

  // Its pins, or one of them.
  if (concepts.has('pins') && !asksKind && !concepts.has('limit')) {
    if (defs.length > 1) return which();
    const def = defs[0]!;
    // "Which pins can I not use" asks for more than the word "not" beside a pin.
    if (hasBoard(def) || concepts.has('not')) return null;
    const extra = about.filter((t) => t.concept !== 'pins' && t.concept !== 'all');
    const wordsOfPin = (name: string): Set<string> => new Set(wordsIn(name).flatMap((w) => [w, single(w)]));
    const meant = def.pins.filter((pin) => extra.length > 0 && extra.every((t) => wordsOfPin(pin.name).has(t.text) || pin.id === t.text));
    if (extra.length && !meant.length) return null;
    const pinSources = def.sources.filter((s) => /\bpins?\b/.test(s.for));
    return answer('part', {
      title: `Pins of the ${def.name}`,
      text: meant.length
        ? `On the ${def.name}, that is ${listWords(meant.map((p) => `pin ${p.name}`))}.`
        : `The ${def.name} has ${def.pins.length === 1 ? 'one pin' : `${def.pins.length} pins`}: ${listWords(def.pins.map((p) => shortPin(p.name)))}.`,
      values: (meant.length ? meant : def.pins).map((pin) => fact(`pin-${pin.id}`, 'Pin', pin.name)),
      sources: pinSources.length ? pinSources : def.sources.length ? def.sources : [LIST],
      actions: actionsFor(def, known),
    });
  }

  // A fact: every word of the question must be found in it, or be the kind of value it holds.
  // With several parts there is nothing to look in, so the words must be ones Anu knows by themselves.
  if (defs.length > 1) return about.every((t) => t.concept !== undefined && (t.concept in KINDS || ['limit', 'value', 'pins', 'trust', 'all'].includes(t.concept))) ? which() : null;
  const def = defs[0]!;
  const wanted = about.filter((t) => t.concept !== 'limit' && t.concept !== 'value');
  if (wanted.some((t) => t.quantity)) return null;
  const unitOfKind = (t: Token): Unit | undefined => (t.concept === undefined ? undefined : KINDS[t.concept]);
  // "A pin" is no pin in particular: what is written beside one pin answers only when the question names that pin.
  const namesPin = wanted.some((t) => t.concept !== 'pins' && unitOfKind(t) === undefined);
  const fitsFact = (f: Fact, t: Token): boolean => {
    if (t.concept === 'pins' && f.kind === 'Pin') return namesPin;
    const unit = unitOfKind(t);
    return f.words.has(t.text) || f.words.has(single(t.text)) || (unit !== undefined && f.units.has(unit));
  };
  let found = index.facts.get(def)!.filter((f) => !(f.kind === 'Pin' && hasBoard(def)) && wanted.every((t) => fitsFact(f, t)));
  if (concepts.has('limit')) {
    // Another number about the same thing is not its limit: for "the most volts", the fact must give a highest voltage.
    const units = wanted.flatMap((t) => unitOfKind(t) ?? []);
    found = found.filter((f) => (units.length ? units.every((u) => f.most.has(u)) : f.limit));
    // "Needs 1.1 V at most" is no limit when the data also says what the part can take.
    const hard = found.filter((f) => f.hard);
    if (hard.length) found = hard;
  }
  if (!found.length) return null;
  const shown = found.slice(0, 6);
  return answer('part', {
    title: `${def.name}: what Anu knows`,
    text: shown.length === 1 ? `${shown[0]!.text.replace(/\.$/, '')}.` : `Anu has ${shown.length} facts on this for the ${def.name}. They are listed below, each with its source.`,
    values: shown.map((f, i) => fact(`fact-${i + 1}`, f.kind, f.text)),
    sources: shown.map((f) => f.source),
    actions: actionsFor(def, known),
    related: [`What is the ${nameToAsk(def)}?`],
  });
}

/** Parts that a loose search word points to: for "did you mean", when there is no answer. */
export function nearParts(asked: Asked): PartDef[] {
  const index = indexOf(asked.known.parts);
  const subject = subjectOf(asked, index);
  if (subject) return [...subject.defs];
  const found = new Set<PartDef>();
  for (const token of asked.words) for (const def of index.loose.get(token.text) ?? []) found.add(def);
  return [...found];
}

/** Every word that names a part, for mending spelling mistakes. */
export const partWords = (parts: readonly PartDef[]): Iterable<string> => indexOf(parts).named.keys();

// Questions about a board: which pins can do PWM, I2C, SPI, interrupts or analog input, what one pin can do, how much
// the pins take, what to take care of, and the board's facts. A board with an entry in packages/boards is answered
// from there; one that is only a part in the circuit, from what is written beside its pins in the parts list.
import { notesOf } from '@anu/boards';
import type { BoardDef, PartDef, PinKind, Source } from '@anu/contract';
import { answer, cannot, fact, value, type Asked } from './asked.ts';
import { plainName } from './parts.ts';
import { article, capital, listWords, read, show, wordsIn, type Token, type Unit } from './text.ts';
import type { Action, Answer, Known, Value } from './types.ts';
import { usualId, unknownModel } from './usual-boards.ts';
import { conceptOf } from './words.ts';

interface Pin {
  readonly id: string;
  /** What is printed beside it: D13. */
  readonly label: string;
  readonly functions: readonly string[];
  readonly kind?: PinKind;
  readonly volts?: number | null;
  readonly amps?: number | null;
  readonly chip?: string;
  readonly warning?: string;
  /** Its `amps` is what it usually drives, and no limit. */
  readonly usual?: true;
  /** Every word of what it can do. Its warning is not among them: that says what to take care of. */
  readonly words: ReadonlySet<string>;
  /** The names among those words, which the data writes in capitals: PWM, MOSI, TOUCH9. */
  readonly names: ReadonlySet<string>;
}

interface Board {
  readonly name: string;
  readonly about: string;
  readonly def?: BoardDef;
  readonly part?: PartDef;
  readonly pins: readonly Pin[];
  readonly sources: readonly Source[];
  /** Only when the currents of its pins are what a pin usually drives and no limits: why, in one sentence. */
  readonly usual?: string;
  /** The words that name it. */
  readonly words: ReadonlySet<string>;
  /** Only the words of its full name. */
  readonly full: ReadonlySet<string>;
}

const PLAIN = new Set(['a', 'the', 'of', 'and', 'or', 'board', 'dev', 'module', 'kit']);
/** The words that name a board. What is in brackets after the name, such as "(30 pins)", is no name. */
const nameWords = (...names: readonly string[]): Set<string> => new Set(names.flatMap((n) => spellings(wordsIn(plainName(n)))).filter((w) => w && !PLAIN.has(w)));
const fullName = (name: string): Set<string> => new Set(wordsIn(plainName(name)).flatMap((w) => w.split('-')));
/** "ESP32-C3-DevKitM-1" by each of its words, and by two of them together: "esp32-c3" and "esp32c3", also "pico2" and "2w". */
const spellings = (words: readonly string[]): string[] => {
  const all = words.flatMap((w) => w.split('-'));
  return all.flatMap((w, i) => (i ? [w, `${all[i - 1]}-${w}`, `${all[i - 1]}${w}`] : [w]));
};
/** Whether a word of a question is one of those. "2 W" has been read as two watts, and "4.0" as a number. */
const names = (board: Board, token: Token): boolean => token.text.split(/[ .]/).every((w) => board.words.has(w)) || board.words.has(token.text.replaceAll(' ', ''));
/** What is printed beside a pin, as it reads in a sentence: `~3` is pin 3. */
const labelOf = (name: string): string => {
  const plain = name.startsWith('~') ? name.slice(1) : name;
  return /^\d+$/.test(plain) ? `pin ${plain}` : plain;
};
/** What a pin can do, as words to look in. */
const doing = (functions: readonly string[]): Pick<Pin, 'words' | 'names'> => ({
  words: new Set(wordsIn(functions.join(' '))),
  // RTC_GPIO0 is one name, and the RTC is its family. It is not "a GPIO".
  names: new Set(
    functions
      .flatMap((f) => f.split(/[^\p{L}\p{N}_]+/u))
      .filter((w) => w.length > 1 && /\p{Lu}/u.test(w) && !/\p{Ll}/u.test(w))
      .flatMap((w) => [w.toLowerCase(), w.split('_')[0]!.toLowerCase()]),
  ),
});

function fromDef(def: BoardDef, part: PartDef | undefined): Board {
  const usual = notesOf(def.id).usualAmps;
  return {
    name: plainName(def.name),
    about: def.about,
    def,
    ...(part ? { part } : {}),
    pins: def.pins.map((p) => ({
      id: p.id,
      label: labelOf(p.name),
      functions: p.functions,
      kind: p.kind,
      volts: p.volts,
      amps: p.amps,
      ...(p.chip === undefined ? {} : { chip: p.chip }),
      ...(p.warning === undefined ? {} : { warning: p.warning }),
      ...(usual !== undefined && p.amps !== null && p.amps > 0 ? { usual: true as const } : {}),
      ...doing(p.functions),
    })),
    sources: def.sources,
    ...(usual === undefined ? {} : { usual }),
    words: nameWords(def.name, def.id, part?.name ?? ''),
    full: fullName(def.name),
  };
}

/** A board that is only a part: "D3 (PWM, interrupt)" is its pin D3 and what it can do. */
function fromPart(part: PartDef): Board {
  const pinSources = part.sources.filter((s) => /\bpins?\b/.test(s.for));
  return {
    name: part.name,
    about: part.about,
    part,
    pins: part.pins.map((p) => {
      const open = p.name.indexOf(' (');
      const functions = open < 0 ? [] : p.name.slice(open + 2).replace(/\)$/, '').split(', ');
      return { id: p.id, label: open < 0 ? p.name : p.name.slice(0, open), functions, ...doing(functions) };
    }),
    sources: pinSources.length ? pinSources : part.sources,
    words: nameWords(part.name, part.type),
    full: fullName(part.name),
  };
}

const cache = new WeakMap<readonly PartDef[], WeakMap<readonly BoardDef[], readonly Board[]>>();

/** Every board Anu knows now: the ones with their own data first, then the ones that are only parts. */
export function boardsOf(known: Known): readonly Board[] {
  let byBoards = cache.get(known.parts);
  if (!byBoards) cache.set(known.parts, (byBoards = new WeakMap()));
  let boards = byBoards.get(known.boards);
  if (!boards) {
    const withData = known.boards.map((def) => fromDef(def, known.parts.find((p) => p.board === def.id)));
    const ids = new Set(known.boards.map((b) => b.id));
    const onlyParts = known.parts.filter((p) => p.category === 'board' && !(p.board !== undefined && ids.has(p.board))).map(fromPart);
    boards = [...withData, ...onlyParts];
    byBoards.set(known.boards, boards);
  }
  return boards;
}

/** R3 and V1: one letter and a number. In a board's name it is its version, and in a circuit it is the name of a part. */
const isMark = (word: string): boolean => /^[a-z]\d{1,2}$/.test(word);
/** The 2 of "Pico 2" and the W of "Pico W" name a board only right after another word of it: "pin 2 of the Pico" does not. */
const isShort = (word: string): boolean => /^(\d+|[a-z]|\d ?[a-z]|\d\.\d)$/.test(word);

/**
 * The words of a question that name a board. A version mark names one only beside another word of the same board:
 * "Uno R3" is the Uno, but "R3" alone is a resistor.
 */
export function boardNaming(asked: Asked): Token[] {
  const boards = boardsOf(asked.known);
  const named = asked.words.filter((t) => boards.some((b) => names(b, t)));
  const strong = named.filter((t) => !isMark(t.text) && !isShort(t.text));
  const out: Token[] = [];
  for (const t of named) {
    const before = asked.all[asked.all.indexOf(t) - 1];
    const beside = isShort(t.text) ? out.filter((o) => o === before) : isMark(t.text) ? strong : [t];
    if (beside.some((o) => boards.some((b) => names(b, t) && names(b, o)))) out.push(t);
  }
  return out;
}

const starts = (words: ReadonlySet<string>, ...heads: readonly string[]): boolean => [...words].some((w) => heads.some((h) => w.startsWith(h) && /^\d*$/.test(w.slice(h.length))));
const any = (words: ReadonlySet<string>, ...list: readonly string[]): boolean => list.some((w) => words.has(w));

/** A pin for signals: not power, ground or reset. */
const forSignals = (p: Pin): boolean => p.kind === 'digital' || p.kind === 'analog';
/** It can only read: it gives no current. A board that is only a part says so in words. */
const inputOnly = (p: Pin): boolean => p.amps === 0 || (p.words.has('input') && p.words.has('only'));

/** Something a pin can be asked for. `name` reads well after "has", "has no" and "with". */
interface Ability {
  readonly name: string;
  /** What is said of a pin with it and of one without it, when "has" and "has no" before the name do not read well. */
  readonly can?: string;
  readonly cannot?: string;
  has(pin: Pin): boolean;
}

/** What a pin can be asked for by one word, and how the data shows it. */
const CAN: Readonly<Record<string, Ability>> = {
  pwm: { name: 'PWM', has: (p) => p.names.has('pwm') },
  i2c: { name: 'I2C', has: (p) => any(p.names, 'i2c', 'sda', 'scl', 'twi') },
  spi: { name: 'SPI', has: (p) => any(p.names, 'spi', 'mosi', 'miso', 'sck', 'ss') },
  interrupt: { name: 'interrupts', has: (p) => any(p.words, 'interrupt', 'interrupts') || starts(p.names, 'int') },
  // "Analog reference" is no analog input, so the word alone is not enough.
  analog: { name: 'analog input', has: (p) => p.kind === 'analog' || (p.words.has('analog') && any(p.words, 'input', 'in')) || starts(p.names, 'adc') },
  serial: { name: 'serial (UART)', has: (p) => any(p.words, 'rx', 'tx', 'uart', 'serial') || starts(p.words, 'rx', 'tx', 'rxd', 'txd') },
  // An analog pin is one too when the data says so: "digital pin 14".
  digital: { name: 'digital input or output', has: (p) => p.kind === 'digital' || p.words.has('digital') },
};
const ANALOG_OUT: Ability = { name: 'analog output', has: (p) => (p.words.has('analog') && p.words.has('output')) || starts(p.names, 'dac') };
const INPUT_ONLY: Ability = { name: 'input only', can: 'can only be an input', cannot: 'can also be an output', has: (p) => (forSignals(p) || p.kind === undefined) && inputOnly(p) };
const OUTPUT: Ability = { name: 'output', can: 'can be an output', cannot: 'cannot be an output', has: (p) => forSignals(p) && typeof p.amps === 'number' && p.amps > 0 };
const INPUT: Ability = { name: 'input', can: 'can be an input', cannot: 'cannot be an input', has: forSignals };
/** Concepts whose words all say one thing, so that one of them in a question fits another in a fact: "total" and "together". */
const SAME = ['total'];

/** The values a board can be asked for, with the unit they are written in. */
const KINDS: Readonly<Record<string, Unit>> = { voltage: 'V', current: 'A' };
/** The words of a question that board answers understand by themselves. */
const UNDERSTOOD = ['pins', 'board', 'all', 'works', 'input', 'output', 'only', 'not', 'care', 'limit', ...Object.keys(KINDS), ...Object.keys(CAN)];

const the = (board: Board): string => `the ${board.name}`;
const idOf = (board: Board): string | undefined => board.def?.id ?? board.part?.board;
const pinText = (pin: Pin): string => {
  const more = [
    ...pin.functions,
    ...(pin.chip ? [`chip pin ${pin.chip}`] : []),
    // Ground is 0 V: that is no limit.
    ...(typeof pin.volts === 'number' && pin.kind !== 'ground' ? [`up to ${show(pin.volts, 'V')}`] : []),
    ...(typeof pin.amps === 'number' ? [pin.amps === 0 ? 'gives no current' : pin.usual ? `drives about ${show(pin.amps, 'A')}, no hard limit` : `up to ${show(pin.amps, 'A')}`] : []),
  ];
  const text = more.length ? more.join(', ') : pin.kind ? `${pin.kind} pin` : 'nothing more is written for it';
  return pin.warning ? `${text}. ${pin.warning.endsWith('.') ? pin.warning.slice(0, -1) : pin.warning}` : text;
};
const pinValue = (pin: Pin): Value => fact(`pin-${pin.id}`, capital(pin.label), pinText(pin));
/** In a list of many pins: only what each one does. */
const pinShort = (pin: Pin): Value => fact(`pin-${pin.id}`, capital(pin.label), pin.functions.join(', ') || (pin.kind ? `${pin.kind} pin` : 'nothing more is written for it'));

/** A pin by what is printed beside it, by its id, or by its number: "pin 13" is D13, and "pin 14" of an Uno is A0. */
function pinsNamed(board: Board, token: Token): Pin[] {
  // "The 3.3 V pin" is the pin 3V3, and "the 5 V pin" is 5V.
  const volts = token.quantity && !token.quantity.bare && token.quantity.unit === 'V' ? token.quantity.value : undefined;
  const text = volts === undefined ? token.text : Number.isInteger(volts) ? `${volts}v` : String(volts).replace('.', 'v');
  const exact = board.pins.filter((p) => p.id.toLowerCase() === text || p.label.toLowerCase().replaceAll(' ', '') === text);
  if (exact.length || !token.quantity?.bare) return exact;
  const names = ['pin ', 'd', 'gpio', 'io', 'gp', 'p'].map((head) => head + text);
  const numbered = board.pins.filter((p) => names.includes(p.label.toLowerCase()) || names.includes(p.id.toLowerCase()));
  return numbered.length ? numbered : board.pins.filter((p) => p.functions.some((f) => wordsIn(f).join(' ').endsWith(`pin ${text}`)));
}

/** The boards that have a pin with this name. */
export const boardsWithPin = (known: Known, token: Token): readonly Board[] => boardsOf(known).filter((b) => pinsNamed(b, token).length > 0);

/** "Analog 3" is A3, "interrupt 0" is INT0 and "GPIO 2" is GPIO2: a number that the word before it names. Null when the word names none. */
function numbered(board: Board, head: Token | undefined, number: string): Pin[] | null {
  if (head?.text === 'gpio' || head?.text === 'io') return board.pins.filter((p) => [p.id, p.label].some((name) => name.toLowerCase() === `${head.text}${number}`));
  if (head?.text === 'adc') return board.pins.filter((p) => p.names.has(`adc${number}`));
  if (head?.concept === 'analog') return board.pins.filter((p) => p.label.toLowerCase() === `a${number}`);
  return head?.concept === 'interrupt' ? board.pins.filter((p) => p.names.has(`int${number}`)) : null;
}

function actionsFor(board: Board, known: Known): Action[] {
  const part = board.part;
  if (!part) return [];
  const inCircuit = [...(known.circuit?.parts.values() ?? [])].filter((p) => p.type === part.type);
  return [
    ...(inCircuit.length ? [{ do: 'show', parts: inCircuit.map((p) => p.id), label: `Show ${listWords(inCircuit.slice(0, 4).map((p) => p.label))} in your circuit` } as const] : []),
    { do: 'place', type: part.type, label: `Put ${article(part.name)} ${part.name} on the circuit` },
  ];
}

/** The units of the values in a sentence of the data. */
function unitsIn(text: string): Set<Unit> {
  const units = new Set<Unit>();
  for (const token of read(text)) if (token.quantity && !token.quantity.bare && token.quantity.unit) units.add(token.quantity.unit);
  return units;
}
/** The pins as a list of what is printed beside them. A name that several pins share is said once: "GND (3 pins)". */
function labelList(pins: readonly Pin[]): string {
  const labels = [...new Set(pins.map((p) => p.label))];
  return listWords(
    labels.map((label) => {
      const count = pins.filter((p) => p.label === label).length;
      return count > 1 ? `${label} (${count} pins)` : label;
    }),
  );
}
const sayPins = (text: string): boolean => wordsIn(text).some((w) => w === 'pin' || w === 'pins');
const isAre = (count: number): string => (count === 1 ? 'is' : 'are');

/** "Can I connect 5 V to a pin": the 5 V is what goes in, and not the pin 5V. */
const isApplied = (asked: Asked, token: Token): boolean => asked.has('connect') && token.quantity?.unit === 'V' && !token.quantity.bare;

/** What decides whether a limit is the same on two boards: that of the pins the question names, else of all pins for signals. */
function limitsOn(board: Board, kind: string, named: readonly Token[]): string {
  const pins = named.flatMap((t) => pinsNamed(board, t));
  const values = (pins.length ? pins : board.pins.filter(forSignals)).map((p) => (kind === 'voltage' ? p.volts : p.amps) ?? 'unknown');
  return [...new Set(values)].sort().join();
}

export function boardAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  const boards = boardsOf(known);
  const caps = Object.keys(CAN).filter((c) => asked.has(c));

  // Which boards there are.
  if (asked.has('board') && !caps.length && !asked.rest(['board', 'all', 'you', 'anu', 'answer', 'part']).length && asked.has('all', 'you', 'anu')) {
    if (!boards.length) return cannot('board', { title: 'Boards', text: 'This Anu has no boards in its data yet.' });
    return answer('board', {
      title: 'Boards in Anu',
      text: `Anu knows ${boards.length === 1 ? 'one board' : `${boards.length} boards`}: ${listWords(boards.map((b) => b.name))}.`,
      values: boards.map((b, i) => fact(`board-${i + 1}`, b.name, b.about)),
      sources: boards.flatMap((b) => b.sources),
      related: boards.slice(0, 3).map((b) => `Which pins of ${the(b)} have PWM?`),
    });
  }

  const other = unknownModel(asked.all, (name, model) => boards.some((b) => b.words.has(name) && b.words.has(model.replaceAll(' ', ''))));
  if (other) {
    const usual = boards.find((b) => idOf(b) === other.id);
    return cannot('board', {
      title: 'Another board',
      text: `Anu has no data for the “${other.said}”.${usual ? ` It does for ${the(usual)}, but the pins and limits of the two can differ.` : ''}`,
      related: usual ? [`Pins of ${the(usual)}`] : ['Which boards do you know?'],
    });
  }

  const naming = boardNaming(asked);
  let found = boards.filter((b) => naming.every((t) => names(b, t)));
  let fromCircuit = false;
  if (!naming.length) {
    const inCircuit = new Set([...(known.circuit?.parts.values() ?? [])].map((p) => p.type));
    const there = boards.filter((b) => b.part && inCircuit.has(b.part.type));
    found = there.length === 1 ? there : [];
    fromCircuit = found.length === 1;
  }
  const asksPins = asked.has('pins');
  const left = asked.rest(UNDERSTOOD, (t) => naming.includes(t));

  // A short name such as "Uno" means its usual board, and "Pico 2" the board without more in its name: not the Pico 2 W.
  // A wrong limit breaks things, so where the boards differ in it, the question comes back.
  let alike: readonly Board[] = [];
  const usual = naming.length && found.length > 1 ? (found.find((b) => idOf(b) === usualId(naming)) ?? found.find((b) => found.every((o) => [...b.full].every((w) => o.full.has(w))))) : undefined;
  if (usual) {
    const kinds = Object.keys(KINDS).filter((k) => asked.has(k) || (k === 'voltage' && left.some((t) => t.quantity?.unit === 'V')));
    const pins = left.filter((t) => !isApplied(asked, t) && pinsNamed(usual, t).length > 0);
    const fitting = found.filter((b) => pins.every((t) => pinsNamed(b, t).length > 0));
    const fullyNamed = [...usual.full].every((w) => naming.some((t) => t.text.split(/[ .]/).includes(w)));
    const differ = kinds.length ? kinds.some((k) => fitting.some((b) => limitsOn(b, k, pins) !== limitsOn(usual, k, pins))) : asked.has('limit', 'care');
    if (differ && !fullyNamed) {
      return cannot('board', {
        title: 'Which board?',
        text: `Which board? The limits of ${listWords(fitting.map(the))} are not the same. Name one of them in your question.`,
        related: fitting.slice(0, 3).map((b) => (kinds[0] ? `Max ${kinds[0]} of a pin of ${the(b)}` : `What is ${the(b)}?`)),
      });
    }
    alike = fullyNamed ? [] : found.filter((b) => b !== usual);
    found = [usual];
  }
  // "What is PWM" names no board and asks for no pins: Anu has no data on what a word means. With one board in the
  // circuit, a pin of it can be asked for by its name alone: "what is A4".
  const itsPin = fromCircuit && left.some((t) => !t.quantity && pinsNamed(found[0]!, t).length > 0);
  if (!asksPins && !naming.length && !(fromCircuit && (caps.length > 0 || itsPin))) return null;

  if (found.length !== 1) {
    if (naming.length && !found.length) return null;
    if (!caps.length && !asksPins) return null;
    // Without a board, the other words must at least be pins of some board we know.
    const candidates = naming.length ? found : boards;
    if (!left.every((t) => candidates.some((b) => pinsNamed(b, t).length > 0))) return null;
    if (!candidates.length) return cannot('board', { title: 'Which board?', text: 'This Anu has no boards in its data yet, so I cannot say what their pins do.' });
    return cannot('board', {
      title: 'Which board?',
      text: `Which board? Anu knows ${listWords(candidates.map(the))}. Name one of them in your question.`,
      related: candidates.slice(0, 3).map((b) => (caps[0] ? `Which pins of ${the(b)} have ${CAN[caps[0]]!.name}?` : `Pins of ${the(b)}`)),
    });
  }

  const said = answerOn(asked, found[0]!, { fromCircuit, naming, caps, left });
  if (!said || !alike.length) return said;
  return { ...said, text: `${said.text} This is for ${the(found[0]!)}, and Anu also has data for ${listWords(alike.map(the))}: ask with that name.`, related: [...said.related, `Pins of ${the(alike[0]!)}`] };
}

interface Heard {
  /** The board is the only one in the circuit, and the question did not name it. */
  readonly fromCircuit: boolean;
  readonly naming: readonly Token[];
  /** The concepts of `CAN` in the question. */
  readonly caps: readonly string[];
  /** The words that are not explained yet. */
  readonly left: readonly Token[];
}

/** The answer about one board. */
function answerOn(asked: Asked, board: Board, { fromCircuit, naming, caps, left }: Heard): Answer | null {
  const { known } = asked;
  const asksPins = asked.has('pins');
  const def = board.def;
  const where = fromCircuit ? `${the(board)} in your circuit` : the(board);
  const sources = board.sources.length ? board.sources : [{ for: 'the pins', title: `Anu's data for ${the(board)}` }];
  const speaks = (list: readonly string[]): Source[] => sources.filter((s) => list.some((w) => wordsIn(s.for).includes(w)));
  // For a question about pins: the sources that speak of what was asked, else the ones about pins, else all of them.
  const about = (words: readonly string[]): readonly Source[] => {
    const [exact, pins] = [speaks(words), speaks(['pin', 'pins'])];
    return exact.length ? exact : pins.length ? pins : sources;
  };
  const pinSources = about(caps.flatMap((c) => [c, ...(c === 'serial' ? ['uart'] : c === 'i2c' ? ['sda'] : [])]));
  const actions = actionsFor(board, known);

  // The pins that the question names. A number can be named by the word before it: "analog 3".
  const byHead = new Map<Token, Pin[]>();
  const heads = new Set<Token>();
  for (const [at, token] of asked.words.entries()) {
    if (!token.quantity?.bare) continue;
    let before = at - 1;
    while (['pins', 'input'].includes(asked.words[before]?.concept ?? '')) before--;
    const pins = numbered(board, asked.words[before], token.text);
    if (!pins) continue;
    if (!pins.length) return null;
    byHead.set(token, pins);
    heads.add(asked.words[before]!);
  }
  const named = left.filter((t) => !heads.has(t)).map((t) => ({ token: t, pins: byHead.get(t) ?? (isApplied(asked, t) ? [] : pinsNamed(board, t)) }));
  const others = named.filter((n) => !n.pins.length).map((n) => n.token);
  const pins = [...new Set(named.flatMap((n) => n.pins))];
  // The warnings of the board that speak of these kinds of value only. The warnings are written for a beginner. One
  // that speaks of two kinds of value is about something else: "the 3.3 V pin gives 50 mA".
  const warned = (units: readonly Unit[]): string[] =>
    (def?.warnings ?? []).filter((w) => {
      const has = unitsIn(w);
      return has.size > 0 && [...has].every((u) => units.includes(u)) && (!asksPins || sayPins(w));
    });
  if (others.some((t) => t.quantity)) {
    // "Can I connect 5 V to a pin": a voltage that names no pin of the board is put beside what its pins take.
    const [applied, ...more] = others.filter((t) => t.concept !== 'connect');
    const volts = applied?.quantity && !applied.quantity.bare && applied.quantity.unit === 'V' && !more.length ? applied.quantity.value : undefined;
    const limits = new Set(board.pins.filter(forSignals).map((p) => p.volts));
    const [limit] = [...limits];
    if (volts === undefined || volts < 0 || !def || !asksPins || pins.length || caps.length || asked.has('not', 'input', 'output', 'only', 'current') || limits.size !== 1 || typeof limit !== 'number') return null;
    const [asks, most] = [show(volts, 'V'), show(limit, 'V')];
    return answer('board', {
      title: `${def.name}: voltage of the pins`,
      text: `${volts > limit ? `No. ${asks} is too much for a digital or analog pin of ${where}: the limit in Anu's data is ${most}.` : `${asks} is not above the limit in Anu's data for a digital or analog pin of ${where}: ${most}.`} ${warned(['V']).join(' ')}`.trim(),
      values: [value('volts', 'The most a digital or analog pin takes', limit, 'V')],
      sources: about(['limit', 'limits']),
      actions,
      related: [`Pins of ${the(board)}`],
    });
  }

  const kinds = Object.keys(KINDS).filter((k) => asked.has(k));
  const not = asked.has('not');
  const [wantsIn, wantsOut] = [asked.has('input'), asked.has('output')];
  // What the pins are asked to be able to do. A word that names a pin by its number asks for nothing more.
  const wanted = caps.filter((c) => asked.words.some((t) => t.concept === c && !heads.has(t)));
  const abilities: Ability[] = [];
  let negated = not;
  /** The words that name no pin are a name written beside pins: MOSI, TOUCH. */
  let byName = false;
  if (!kinds.length) {
    if (wantsOut && !wantsIn && wanted.includes('analog')) abilities.push(ANALOG_OUT);
    else if (wantsIn && asked.has('only')) abilities.push(INPUT_ONLY);
    else if (not && wantsOut && !wantsIn) {
      // "Cannot be an output" says the same as "input only".
      abilities.push(INPUT_ONLY);
      negated = false;
    } else if (asked.has('only')) return null;
    else if (wantsOut) abilities.push(OUTPUT);
    else if (wantsIn && !wanted.includes('analog')) abilities.push(INPUT);
    abilities.push(...wanted.filter((c) => !(c === 'analog' && abilities.includes(ANALOG_OUT))).map((c) => CAN[c]!));
    // In a question about pins, any other word must be a name that the data writes beside a pin: MOSI, TOUCH.
    // "Not" such a name says nothing.
    if (others.length && not) return null;
    // "Power pins" and "ground pins" are the pins of that kind.
    const ofKind = (t: Token, p: Pin): boolean => p.kind === t.text && asked.words[asked.words.indexOf(t) + 1]?.concept === 'pins';
    const theName: Ability = { name: `“${others.map((t) => t.text).join(' ')}”`, has: (p) => others.every((t) => p.names.has(t.text) || starts(p.names, t.text) || ofKind(t, p)) };
    // One pin can be asked for such a name too, when the board has it somewhere: "does D25 have DAC".
    if (others.length && (pins.length ? board.pins.some(theName.has) : asksPins || abilities.length > 0)) {
      abilities.push(theName);
      byName = true;
    }
  }
  const what = listWords(abilities.map((a) => a.name));
  const can = (pin: Pin): boolean => abilities.every((a) => a.has(pin));
  // "Has PWM" and "has no PWM", or "can be an output" and "cannot be an output".
  const only = abilities.length === 1 ? abilities[0]! : undefined;
  const does = (count: number): string => only?.can ?? `${count === 1 ? 'has' : 'have'} ${what}`;
  const doesNot = (count: number): string => only?.cannot ?? `${count === 1 ? 'has' : 'have'} no ${what}`;
  const withIt = only?.can ? `that ${only.can}` : `with ${what}`;
  const withoutIt = only?.cannot ? `that ${only.cannot}` : `without ${what}`;
  // No pin in the data is not the same as no pin on the board, so this is no answer.
  const none = (): Answer => cannot('board', { title: `Pins of ${the(board)} ${withIt}`, text: `Anu's data for ${where} names no pin ${withIt}. That does not prove the board has none.`, actions, related: [`Pins of ${the(board)}`] });
  /** The pins that fit, each chip pin once: SDA of the Uno is A4 again. And the ones left out for that. */
  const once = (fitting: readonly Pin[]): { readonly first: Pin[]; readonly again: Pin[]; readonly note: string } => {
    const firstOf = (p: Pin): Pin => (p.chip === undefined ? p : fitting.find((o) => o.chip === p.chip)!);
    const [first, again] = [fitting.filter((p) => firstOf(p) === p), fitting.filter((p) => firstOf(p) !== p)];
    const note = again.length ? ` ${listWords(again.map((p) => p.label))} ${isAre(again.length)} the same chip ${again.length === 1 ? 'pin' : 'pins'} as ${listWords(again.map((p) => firstOf(p).label))}, so ${again.length === 1 ? 'it is' : 'they are'} not counted again.` : '';
    return { first, again, note };
  };

  if (pins.length) {
    if ((others.length && !byName) || negated) return null;
    const labels = [...new Set(pins.map((p) => p.label))];
    const names = listWords(labels);
    const title = capital(`${names} of ${the(board)}`);
    // Pins with one name that do the same, such as three GND, are told once.
    const groups: { readonly pin: Pin; count: number }[] = [];
    for (const pin of pins) {
      const group = groups.find((g) => g.pin.label === pin.label && pinText(g.pin) === pinText(pin));
      if (group) group.count++;
      else groups.push({ pin, count: 1 });
    }
    const told = (more: (pin: Pin) => readonly string[] = () => []): string => groups.map(({ pin, count }) => [`${capital(pin.label)} of ${where}${count > 1 ? ` (${count} pins)` : ''}: ${pinText(pin)}.`, ...more(pin)].join(' ')).join(' ');
    if (kinds.length) {
      // How much the pins take. What the data does not have is said, and no number is made up.
      const missing = (pin: Pin): string[] => kinds.filter((k) => typeof (k === 'voltage' ? pin.volts : pin.amps) !== 'number').map((k) => `Anu's data has no ${k} limit for ${pin.label}.`);
      const one = pins.length === 1 ? pins[0]! : undefined;
      const usual = kinds.includes('current') && board.usual !== undefined && pins.some((p) => p.usual);
      return answer('board', {
        title,
        text: `${told(missing)}${usual ? ` ${board.usual}` : ''}`,
        values: [
          ...pins.map(pinValue),
          ...(one && kinds.includes('voltage') && typeof one.volts === 'number' ? [value('volts', `The most ${one.label} takes`, one.volts, 'V')] : []),
          ...(one && kinds.includes('current') && typeof one.amps === 'number' ? [value('amps', one.usual ? `What ${one.label} usually drives` : `The most ${one.label} gives or takes`, one.amps, 'A')] : []),
        ],
        sources: pinSources,
        actions,
      });
    }
    if (abilities.length) {
      // Yes or no.
      const all = once(board.pins.filter(can)).first;
      const yes = pins.every(can);
      // "No" must come from data. When the data names no such pin at all, it may only be silent about it.
      if (!all.length) return none();
      return answer('board', {
        title,
        text: yes ? `Yes. ${capital(names)} of ${where} ${does(labels.length)}.` : `No. ${capital(names)} of ${where} ${doesNot(labels.length)}. The pins ${withIt} are ${listWords(all.map((p) => p.label))}.`,
        values: pins.map(pinValue),
        sources: pinSources,
        actions,
      });
    }
    return answer('board', { title, text: told(), values: pins.map(pinValue), sources: pinSources, actions });
  }

  // How much the pins of the board take, in general. Only a board with its own data says that.
  if (kinds.length && !others.length) {
    if (!def || negated) return null;
    // "The most current of a PWM pin": the answer for every pin holds for it too, when the board has such a pin.
    if (wanted.length && !board.pins.some((p) => forSignals(p) && wanted.every((c) => CAN[c]!.has(p)))) return null;
    // The warnings come first, then the facts.
    const units = kinds.map((k) => KINDS[k]!);
    const warnings = warned(units);
    const named_ = def.facts.filter((f) => kinds.some((k) => wordsIn(f.name).includes(k)));
    const byUnit = def.facts.filter((f) => units.some((u) => unitsIn(f.value).has(u)));
    const facts = (named_.length ? named_ : byUnit).filter((f, _, all) => !asksPins || sayPins(f.name) || !all.some((o) => sayPins(o.name)));
    // Without either, what is written for the pins themselves.
    const signal = board.pins.filter(forSignals);
    const ofPins = kinds.flatMap((k): Value[] => {
      const [unit, id] = k === 'voltage' ? (['V', 'volts'] as const) : (['A', 'amps'] as const);
      const numbers = new Set(signal.map((p) => (k === 'voltage' ? p.volts : p.amps)));
      const [only] = [...numbers];
      // What a pin usually drives is no limit.
      if (k === 'current' && board.usual !== undefined) return [];
      return numbers.size === 1 && typeof only === 'number' ? [value(id, `The most a digital or analog pin ${k === 'voltage' ? 'takes' : 'gives or takes'}`, only, unit)] : [];
    });
    if (!warnings.length && !facts.length && !ofPins.length) return null;
    return answer('board', {
      title: `${def.name}: ${listWords(kinds)} of the pins`,
      text: warnings.length ? warnings.join(' ') : facts.length ? facts.map((f) => `${f.name}: ${f.value}.`).join(' ') : ofPins.map((v) => `${v.name}: ${v.text}.`).join(' '),
      values: [...facts.map((f, i) => fact(`fact-${i + 1}`, f.name, f.value)), ...(warnings.length || facts.length ? [] : ofPins)],
      sources: [...facts.map((f) => def.sources[f.source] ?? sources[0]!), ...(facts.length ? speaks(['limit', 'limits']) : about(['limit', 'limits']))],
      actions,
      related: [`Pins of ${the(board)}`],
    });
  }

  // What to take care of: "which pins can I not use", "which pins can be damaged", "limits of the Uno".
  // "Which pins do not work" is not that: it asks for what the data does not have.
  if (!kinds.length && !abilities.length && ((negated && !asked.has('works')) || asked.has('care', 'limit'))) {
    if (!def?.warnings.length) return null;
    return answer('board', {
      title: `${def.name}: what to take care of`,
      text: `Anu's data has ${def.warnings.length === 1 ? 'one warning' : `${def.warnings.length} warnings`} for ${where}. ${def.warnings.length === 1 ? 'It is' : 'They are'} listed below.`,
      values: def.warnings.map((w, i) => fact(`warning-${i + 1}`, 'Take care', w)),
      sources: about(['limit', 'limits']),
      actions,
      related: [`Pins of ${the(board)}`],
    });
  }

  // The pins that can do all that was asked for. When a word names nothing beside a pin, it may be in a fact, and so
  // may a "not" that is about nothing a pin can do.
  const fitting = board.pins.filter(can);
  if (!kinds.length && (abilities.length || (asksPins && !negated)) && !(others.length && !fitting.length)) {
    if (negated) {
      // "Which pins have no PWM": of the pins for signals. Only a board with its own data says which those are.
      if (!def) return null;
      const { first, again, note } = once(board.pins.filter((p) => forSignals(p) && !can(p)));
      const title = `Pins of ${the(board)} ${withoutIt}`;
      if (!first.length) return answer('board', { title, text: `On ${where}, every digital and analog pin ${does(1)}.`, sources: pinSources, actions });
      return answer('board', {
        title,
        text: `On ${where}, ${first.length === 1 ? `one digital or analog pin ${doesNot(1)}` : `${first.length} digital and analog pins ${doesNot(first.length)}`}: ${listWords(first.map((p) => p.label))}.${note}`,
        values: [...first, ...again].map(first.length + again.length > 3 ? pinShort : pinValue),
        sources: pinSources,
        actions,
      });
    }
    const title = abilities.length ? `Pins of ${the(board)} ${withIt}` : `Pins of ${the(board)}`;
    if (!fitting.length) {
      // When every pin for signals gives current, the data does say that none of them is input only.
      if (only === INPUT_ONLY && def && board.pins.filter(forSignals).every((p) => typeof p.amps === 'number')) return answer('board', { title, text: `On ${where}, every digital and analog pin ${doesNot(1)}.`, sources: pinSources, actions });
      return none();
    }
    if (!abilities.length) {
      return answer('board', {
        title,
        text: `${capitalThe(where)} has ${fitting.length} pins: ${labelList(fitting)}.`,
        values: fitting.map(pinShort),
        sources: pinSources,
        actions,
      });
    }
    const { first, again, note } = once(fitting);
    let text = `On ${where}, ${first.length === 1 ? `one pin ${does(1)}` : `${first.length} pins ${does(first.length)}`}: ${labelList(first)}.${note}`;
    if (only === CAN['digital']) {
      // The pins made for it come first, then the analog pins that can do it too, and the ones that cannot.
      const [made, also] = [first.filter((p) => p.kind === 'digital'), first.filter((p) => p.kind !== 'digital')];
      const never = board.pins.filter((p) => p.kind === 'analog' && !fitting.includes(p));
      text =
        `On ${where}, ${made.length === 1 ? 'one pin is a digital pin' : `${made.length} pins are digital pins`}: ${listWords(made.map((p) => p.label))}.` +
        (also.length ? ` ${also.length} more can also be used as digital pins: ${listWords(also.map((p) => p.label))}.` : '') +
        note +
        (never.length ? ` ${listWords(never.map((p) => p.label))} ${never.length === 1 ? 'is an analog pin' : 'are analog pins'} with no digital use in Anu's data.` : '');
    }
    return answer('board', {
      title,
      text,
      values: [...first, ...again].map(fitting.length > 3 ? pinShort : pinValue),
      sources: pinSources,
      actions,
    });
  }

  // The board itself, or one of its facts. Only with its own data: as a part it is answered like any part.
  if (!def) return null;
  // Every word that is left must be in the fact, also "not" and "only". "Wi-Fi" in the data is "wifi" in a question,
  // and "regulators" is "regulator". A word for a kind of value also fits a fact that holds such a value.
  const single = (word: string): string => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word);
  const factWords = (f: BoardDef['facts'][number]): Set<string> => new Set(wordsIn(`${f.name} ${f.value}`).flatMap((w) => [w, w.replaceAll('-', ''), single(w)]));
  const needed = asked.rest(['pins', 'board', 'all', 'works', 'limit', ...Object.keys(KINDS)], (t) => naming.includes(t));
  // "Do not work" alone asks for what no fact has: a fact with "not" in it does not answer it.
  if (asked.has('works') && needed.length > 0 && needed.every((t) => t.concept === 'not')) return null;
  const facts = def.facts.filter((f) => {
    const words = factWords(f);
    const same = (t: Token): boolean => t.concept !== undefined && SAME.includes(t.concept) && [...words].some((w) => conceptOf(w) === t.concept);
    return needed.every((t) => words.has(t.text) || words.has(single(t.text)) || same(t)) && kinds.every((k) => words.has(k) || unitsIn(f.value).has(KINDS[k]!)) && (!asksPins || words.has('pin'));
  });
  const asksFact = needed.length > 0 || kinds.length > 0 || asksPins;
  if (asksFact && !facts.length) return null;
  const shown = asksFact ? facts : def.facts;
  return answer('board', {
    title: asksFact ? `${def.name}: ${listWords(shown.map((f) => f.name.toLowerCase()))}` : def.name,
    text: asksFact ? shown.map((f) => `${f.name}: ${f.value}.`).join(' ') : `${def.about}${def.warnings.length ? ` Take care: ${def.warnings.join(' ')}` : ''}`,
    values: [...shown.map((f, i) => fact(`fact-${i + 1}`, f.name, f.value)), ...(asksFact ? [] : [fact('pins', `${def.pins.length} pins`, def.pins.map((p) => p.name).join(', '))])],
    sources: asksFact ? shown.map((f) => def.sources[f.source] ?? sources[0]!) : [...sources, { for: "the maker's page", title: def.page }],
    actions,
    related: [`Which pins of ${the(board)} have PWM?`, `Pins of ${the(board)}`],
  });
}

const capitalThe = (text: string): string => text.replace(/^the/, 'The');

/** Every word that names a board, for mending spelling mistakes. */
export const boardWords = (known: Known): string[] => boardsOf(known).flatMap((b) => [...b.words]);

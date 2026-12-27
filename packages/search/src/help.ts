// How to do something in Anu, what these answers are, and what to say when there is no answer.
// The keys are never written here: they are read from the window's own list of commands, so they cannot go out of date.
import type { PartDef, Source } from '@anu/contract';
import { answer, fact, type Asked } from './asked.ts';
import { boardsOf } from './boards.ts';
import { indexOf, nameToAsk, nearParts, subjectOf } from './parts.ts';
import { listWords, wordsIn } from './text.ts';
import type { Action, Answer, Known, KnownCommand, Value } from './types.ts';
import { isFiller } from './words.ts';

const HELP: Source = { for: 'how Anu is used', title: "Anu's own help, and its list of commands and keys" };
const ABOUT: Source = { for: 'how these answers are made', title: "Anu's design: exact answers from its own data, without a model (decision 0015)" };

/** The names of the screens, by their ids in the window. */
const SCREENS = { circuit: 'Design', boards: 'Library', code: 'Code', learn: 'Learn' } as const;
type ScreenId = keyof typeof SCREENS;

interface Guide {
  readonly id: string;
  readonly title: string;
  /** One of these groups of words must be in the question, whole. */
  readonly asks: readonly (readonly string[])[];
  /** Other words that may be in it. */
  readonly also: readonly string[];
  /** It may name a part: "how do I add a resistor". */
  readonly part?: true;
  readonly screen: ScreenId;
  /** `{id|words}` is a command: shown with its key when the window has it, else as the words. */
  readonly steps: readonly string[];
}

const GUIDES: readonly Guide[] = [
  {
    id: 'wire',
    title: 'Draw a wire',
    asks: [['wire'], ['connect'], ['join'], ['jodna'], ['jode']],
    also: ['draw', 'make', 'add', 'two', 'part', 'pin', 'circuit', 'new'],
    screen: 'circuit',
    steps: [
      'On the Design screen, drag from one pin to another. That draws a wire.',
      'Or use {wire|Draw a wire}: click a pin, a wire or empty paper to start, then click a pin or a wire to join it. A click on empty paper makes a corner.',
      'Esc stops drawing.',
    ],
  },
  {
    id: 'place',
    title: 'Put a part on the circuit',
    asks: [['add'], ['place'], ['insert']],
    also: ['part', 'circuit', 'page', 'new'],
    part: true,
    screen: 'circuit',
    steps: [
      'On the Design screen, click the part in the parts panel on the left, then click on the page where it should go. You can also drag it from the panel onto the page.',
      'While you hold it, {turn|Turn} turns it and {mirror|Mirror} mirrors it. Esc stops.',
      '{find-part|Search the parts} finds a part by its name.',
    ],
  },
  {
    id: 'value',
    title: 'Change the value of a part',
    asks: [['change'], ['set'], ['edit']],
    also: ['value', 'resistance', 'voltage', 'capacitance', 'colour', 'color', 'part', 'circuit'],
    part: true,
    screen: 'circuit',
    steps: ['Click the part on the Design screen. Its card opens with its values, under “Values”.', 'Type the new value there, such as 4k7 or 100n, and press Enter.'],
  },
  {
    id: 'measure-voltage',
    title: 'Measure a voltage',
    asks: [['measure', 'voltage'], ['voltmeter'], ['read', 'voltage'], ['see', 'voltage']],
    also: ['part', 'circuit', 'wire', 'pin'],
    screen: 'circuit',
    steps: [
      'Switch the power on: {power|Power on or off}.',
      'Click a part. Its card shows the voltage across it under “Measured now”. Click a wire to see its voltage against ground.',
      'For a meter that stays on the page, put a Voltmeter across the part: one pin on each side of it.',
    ],
  },
  {
    id: 'measure-current',
    title: 'Measure a current',
    asks: [['measure', 'current'], ['ammeter'], ['read', 'current'], ['see', 'current']],
    also: ['part', 'circuit', 'wire'],
    screen: 'circuit',
    steps: [
      'Switch the power on: {power|Power on or off}.',
      'Click a part or a wire. Its card shows the current under “Measured now”.',
      'For a meter that stays on the page, put an Ammeter in line with the part, never straight across a supply.',
    ],
  },
  {
    id: 'scope',
    title: 'Use the oscilloscope',
    asks: [['oscilloscope'], ['scope'], ['wave'], ['waveform'], ['probe']],
    also: ['see', 'open', 'signal', 'clip', 'channel', 'circuit'],
    screen: 'circuit',
    steps: [
      'Open the Oscilloscope tab under the drawing, on the Design screen.',
      'Use {clip-1|Clip channel 1 on}, then click a wire or a pin. Channel 2 works the same way: {clip-2|Clip channel 2 on}.',
      'Switch the power on, {power|Power on or off}, and the wave is drawn.',
      '{scope-auto|Oscilloscope: set up automatically} chooses the scales for you.',
    ],
  },
  {
    id: 'simulate',
    title: 'Run the circuit',
    asks: [['simulate'], ['simulation'], ['start', 'circuit'], ['run', 'circuit'], ['test', 'circuit']],
    also: ['start', 'run', 'begin', 'circuit'],
    screen: 'circuit',
    steps: [
      'On the Design screen, press Run at the top: {power|Power on or off}.',
      'Anu then shows the voltages and currents live, and warns about mistakes.',
      '{pause|Pause} holds the time still, and {reset|Back to time zero} starts again.',
    ],
  },
  {
    id: 'run-code',
    title: 'Run your program on the virtual board',
    asks: [['run', 'program'], ['run', 'code'], ['run', 'sketch'], ['start', 'program']],
    also: ['board', 'virtual', 'arduino'],
    screen: 'code',
    steps: ['Put a board on the circuit, for example an Arduino Uno.', 'On the Code screen, use {run|Run on the virtual board}. Anu builds the code and starts it on the board in your circuit.', '{build|Build} only checks the code.'],
  },
  {
    id: 'build',
    title: 'Build your code',
    asks: [['build'], ['compile'], ['verify']],
    also: ['code', 'program', 'sketch', 'project'],
    screen: 'code',
    steps: ['On the Code screen, use {build|Build}. Anu checks the code and lists the problems the compiler finds.', '{run|Run on the virtual board} builds it too, and then starts it on the board in your circuit.'],
  },
  {
    id: 'library',
    title: 'Get a library or a board pack',
    asks: [['library'], ['librarie'], ['pack']],
    also: ['install', 'add', 'get', 'new', 'board', 'arduino', 'code'],
    screen: 'code',
    steps: ['On the Code screen, use {packs|Board packs and libraries}.', 'It lists the board packs, and it searches the libraries by name. Each one has an Install button.'],
  },
  {
    id: 'upload',
    title: 'Upload to a real board',
    asks: [['upload'], ['flash']],
    also: ['code', 'program', 'sketch', 'board', 'real', 'arduino'],
    screen: 'code',
    steps: ['Connect the board with a USB cable.', 'On the Code screen, choose the board and its port, then use {upload|Upload to the real board}.', 'If it does not work, {doctor|Check the connection} looks for the cause.'],
  },
  {
    id: 'example',
    title: 'Open an example',
    asks: [['example'], ['sample']],
    also: ['open', 'start', 'load', 'circuit', 'see', 'all'],
    screen: 'learn',
    steps: ['On the Learn screen, every example has a card with a small picture of its circuit: press Open on one.', 'Or use {palette|Find a command or a part} and type “example”.', 'Each one opens on the Design screen, where you can change it.'],
  },
  {
    id: 'breadboard',
    title: 'See your circuit on a breadboard in 3D',
    asks: [['breadboard'], ['3d'], ['bench']],
    also: ['see', 'open', 'view', 'show', 'circuit', 'part', 'real', 'move', 'place', 'turn', 'board'],
    screen: 'circuit',
    steps: [
      'On the Design screen, choose “3D breadboard” above the drawing, or “Both” to see it beside the schematic. Anu puts the parts of your circuit into the holes and draws the wires.',
      'Drag a part to move it to other holes. {bench-turn|Turn on the breadboard} turns the part you picked.',
      'Drag beside the parts to look from another side, and turn the mouse wheel to come closer. {bench-fit|Breadboard: show everything} brings it all back into view.',
      'New parts and wires are added in the schematic.',
    ],
  },
  {
    id: 'learn',
    title: 'Learn to use Anu',
    asks: [['learn'], ['tour'], ['lesson'], ['tutorial'], ['beginner']],
    also: ['start', 'begin', 'take', 'open', 'see', 'circuit', 'electronics', 'use', 'first'],
    screen: 'learn',
    steps: [
      'Open the Learn screen. “Your first circuit in 1 minute” takes you from three parts to a lit LED.',
      '{tour|Take the tour} shows you round the window.',
      'Below that are the examples. Each card says what you learn from it.',
    ],
  },
  {
    id: 'datasheet',
    title: 'See the pins and the data sheet of a part or a board',
    asks: [['datasheet'], ['pinout'], ['library', 'part'], ['data', 'sheet']],
    also: ['see', 'open', 'find', 'part', 'board', 'pin', 'chip'],
    screen: 'boards',
    steps: ['On the Library screen, search for the part or the board and click it. You see its pins, its facts and its picture.', 'In a circuit, click the part: its card has the tabs “Pins” and “Datasheet”.'],
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    asks: [['shortcut'], ['keyboard'], ['key']],
    also: ['all', 'see', 'shortcut', 'keyboard', 'key'],
    screen: 'circuit',
    steps: ['{shortcuts|Shortcuts} lists every key.', '{palette|Find a command or a part} finds any command by its name.'],
  },
];

/** The ids of the window's commands that the guides name. The window's tests check that each one exists. */
export const GUIDE_COMMANDS: readonly string[] = [
  ...new Set(
    GUIDES.flatMap((g) => g.steps).flatMap((step) =>
      step
        .split('{')
        .slice(1)
        .map((rest) => rest.slice(0, rest.indexOf('|'))),
    ),
  ),
];

/** Words of a how-to question that say nothing about which command is meant. */
const COMMON = new Set(['change', 'switch', 'set', 'make', 'open', 'see', 'start', 'turn', 'part', 'circuit', 'project', 'code', 'program', 'sketch', 'file', 'screen', 'new', 'button', 'anu']);
const single = (word: string): string => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

const withKey = (c: KnownCommand): string => (c.keys?.[0] ? `${c.name} (${c.keys[0]})` : c.name);

/** Puts the real commands and keys into a step. */
function fill(step: string, commands: readonly KnownCommand[]): string {
  let out = '';
  let at = 0;
  for (;;) {
    const open = step.indexOf('{', at);
    const close = open < 0 ? -1 : step.indexOf('}', open);
    if (close < 0) return out + step.slice(at);
    const [id = '', words = ''] = step.slice(open + 1, close).split('|');
    const command = commands.find((c) => c.id === id);
    out += step.slice(at, open) + (command ? withKey(command) : words);
    at = close + 1;
  }
}

const isScreen = (id: string | undefined): id is ScreenId => id !== undefined && Object.hasOwn(SCREENS, id);
const goTo = (screen: string | undefined): Action[] => (isScreen(screen) ? [{ do: 'go', screen, label: `Go to the ${SCREENS[screen]} screen` }] : []);

export function howAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  if (!asked.has('how', 'where')) return null;
  const tokens = asked.words.filter((t) => t.concept !== 'how' && t.concept !== 'where');
  if (!tokens.length || tokens.some((t) => t.quantity)) return null;
  const texts = tokens.map((t) => single(t.text));
  const commands = known.commands ?? [];
  const subject = subjectOf(asked, indexOf(known.parts));

  for (const guide of GUIDES) {
    if (!guide.asks.some((group) => group.every((w) => texts.includes(w)))) continue;
    const fine = tokens.every((t) => {
      const text = single(t.text);
      return guide.asks.some((g) => g.includes(text)) || guide.also.includes(text) || (guide.part === true && (subject?.tokens.includes(t) ?? false));
    });
    if (!fine) continue;
    const steps = guide.steps.map((s) => fill(s, commands));
    const named = guide.part && subject?.defs.length === 1 ? subject.defs[0] : undefined;
    const examples = guide.id === 'example' ? (known.examples ?? []) : [];
    const values: Value[] = examples.map((x) => fact(`example-${x.id}`, x.name, x.about));
    return answer('how', {
      title: guide.title,
      text: steps[0]!,
      values,
      // The first step is the answer itself: the rest is what comes after it, or another way.
      steps: steps.slice(1),
      sources: [HELP],
      actions: [
        ...(named && guide.id === 'place' ? [{ do: 'place', type: named.type, label: `Put ${named.name} on the circuit now` } as const] : []),
        ...examples.slice(0, 3).map((x) => ({ do: 'example', id: x.id, label: `Open the example “${x.name}”` }) as const),
        ...goTo(guide.screen),
      ],
    });
  }

  // A command of the window, found by its name and its search words.
  const scored = commands.flatMap((command) => {
    // "Zoom out": the small words of a name count when they are asked for, but they are not needed.
    const every = wordsIn(command.name).map(single);
    const name = new Set(every.filter((w) => !isFiller(w)));
    const words = new Set([...every, ...(command.words ?? []).flatMap((w) => wordsIn(w).map(single))]);
    const hits = texts.filter((t) => words.has(t)).length;
    if (!hits || !texts.every((t) => words.has(t) || COMMON.has(t))) return [];
    const whole = name.size > 0 && [...name].every((w) => texts.includes(w));
    return [{ command, score: (whole ? 100 : 0) + hits }];
  });
  if (!scored.length) return null;
  const best = Math.max(...scored.map((s) => s.score));
  const found = scored.filter((s) => s.score === best).map((s) => s.command);
  if (found.length > 3) return null;
  const how = (c: KnownCommand): string => {
    const key = c.keys?.[0];
    const place = isScreen(c.screen) ? ` on the ${SCREENS[c.screen]} screen` : '';
    return key ? `Press ${key}${place}, or click its button.` : `Use its button${place}, or find it by name with Ctrl+K.`;
  };
  return answer('how', {
    title: found.length === 1 ? found[0]!.name : 'Commands that fit',
    text: found.map((c) => `${c.name}: ${how(c)}`).join(' '),
    values: found.map((c) => fact(`command-${c.id}`, c.name, c.keys?.length ? `Key: ${c.keys.join(' or ')}` : 'No key')),
    sources: [HELP],
    actions: goTo(found[0]!.screen),
  });
}

// ── What these answers are ─────────────────────────────────────────────

/** Questions that show what can be asked. Only ones that the data in use can answer. */
function samples(known: Known): { readonly q: string; readonly about: readonly string[] }[] {
  const has = (type: string): boolean => known.parts.some((p) => p.type === type);
  const board = boardsOf(known)[0];
  return [
    ...(has('led') ? [{ q: 'What resistor for a red LED on 5 V?', about: ['led', 'colour'] }] : []),
    { q: 'What is the current through 220 ohm at 5 V?', about: ['current', 'voltage', 'resistance', 'power', 'ohmslaw', 'resistor'] },
    { q: 'What is wrong with my circuit?', about: ['wrong', 'circuit', 'not', 'works', 'why'] },
    { q: 'Voltage divider 9 V, 10k and 4k7', about: ['divider', 'output'] },
    { q: 'RC time constant of 10k and 100n', about: ['rc', 'time', 'cutoff', 'filter', 'charge', 'capacitor'] },
    { q: '555 frequency with 1k, 10k and 10 µF', about: ['t555', 'timer', 'frequency', 'astable', 'monostable', 'pulse', 'period', 'duty'] },
    { q: 'Colour code of 4k7', about: ['colourcode'] },
    { q: '10k and 10k in parallel', about: ['parallel', 'series', 'total'] },
    { q: 'Gain of a non-inverting amplifier with 10k and 1k', about: ['gain', 'opamp', 'inverting', 'noninverting'] },
    ...(has('capacitor') ? [{ q: 'What is a capacitor?', about: ['part', 'all', 'works'] }] : []),
    ...(has('555') ? [{ q: 'Pins of the 555 timer', about: ['pins'] }] : []),
    ...(board ? [{ q: `Which pins of the ${board.name} have PWM?`, about: ['board', 'pwm', 'i2c', 'spi', 'interrupt', 'analog', 'serial', 'input'] }] : []),
    { q: 'What does the compiler error mean?', about: ['compiler', 'error', 'code', 'build', 'line', 'gcc', 'write'] },
    { q: 'How do I draw a wire?', about: ['how', 'where', 'connect'] },
  ];
}

/** Questions to click on the Ask screen. */
export const starters = (known: Known): string[] => samples(known).map((s) => s.q);

export function aboutAnswer(asked: Asked): Answer | null {
  if (!asked.has('ai', 'internet', 'you', 'anu', 'answer', 'who')) return null;
  if (asked.rest(['ai', 'internet', 'you', 'anu', 'answer', 'who', 'works', 'how']).length) return null;
  return answer('anu', {
    title: 'How these answers are made',
    text: "No AI model answers here, and no internet is used. Every answer is looked up or worked out from Anu's own data: its parts, its boards, formulas, your open circuit and your last build. Each one names its source. When Anu has no data, it says so and does not guess.",
    values: [
      fact('topic-parts', 'Parts', 'What a part is and does, its pins and its limits'),
      fact('topic-boards', 'Boards', 'What a pin can do, and which pins have PWM, I2C, SPI, interrupts or analog input'),
      fact('topic-sums', 'Calculations', "Ohm's law, power, the resistor for an LED, voltage divider, RC time, 555 timer, op-amp gain, colour code, series and parallel"),
      fact('topic-circuit', 'Your circuit', 'What is wrong with it, and the voltage, current and power of a part while the power is on'),
      fact('topic-code', 'Your code', 'What a compiler error of your last build means'),
      fact('topic-how', 'Using Anu', 'How to draw a wire, measure, run a program and more'),
    ],
    sources: [ABOUT],
    related: starters(asked.known).slice(0, 4),
  });
}

// ── No answer ──────────────────────────────────────────────────────────

const askAbout = (def: PartDef): string => `What is the ${nameToAsk(def)}?`;

export function unknownAnswer(asked: Asked): Answer {
  const { known } = asked;
  const related: string[] = [];
  // The values that were given, in a question that can be answered.
  const given = asked.given;
  const [volts, ohms, amps] = (['V', 'Ω', 'A'] as const).map((unit) => given.find((g) => g.unit === unit));
  if (volts && ohms) related.push(`What is the current through ${ohms.text} at ${volts.text}?`);
  else if (volts && amps) related.push(`What resistance do I need for ${volts.text} and ${amps.text}?`);
  else if (ohms && amps) related.push(`What is the voltage across ${ohms.text} with ${amps.text}?`);
  // A part that the words point to, although the question is not about it.
  for (const def of nearParts(asked).slice(0, 2)) related.push(askAbout(def));
  const concepts = new Set(asked.words.flatMap((t) => (t.concept ? [t.concept] : [])));
  const all = samples(known);
  const ranked = all
    .map((s, at) => ({ s, at, score: s.about.filter((c) => concepts.has(c)).length }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.at - b.at);
  for (const { s } of [...ranked, ...all.map((s) => ({ s }))]) if (related.length < 3 && !related.includes(s.q)) related.push(s.q);
  return {
    status: 'unknown',
    topic: 'none',
    title: 'No data on this',
    text: `I don't have data on this. I answer from Anu's own data only, and I do not guess. ${related.length ? `Questions I can answer: ${listWords(related.map((q) => `“${q}”`), 'or')}` : ''}`.trim(),
    values: [],
    steps: [],
    sources: [],
    actions: [],
    related,
  };
}

/** The words of the commands and the guides, for mending spelling mistakes. */
export function helpWords(known: Known): string[] {
  const commands = (known.commands ?? []).flatMap((c) => [...wordsIn(c.name), ...(c.words ?? []).flatMap((w) => wordsIn(w))]);
  return [...commands, ...GUIDES.flatMap((g) => [...g.asks.flat(), ...g.also]), ...COMMON];
}

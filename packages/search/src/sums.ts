// Calculations, each with its formula, its steps and where the formula comes from. Nothing here is looked up or guessed:
// a value that is missing is asked for, and a value that cannot be is said to be so.
import type { Source } from '@anu/contract';
import { answer, cannot, fact, unclearText, value, type Asked, type Given } from './asked.ts';
import { article, capital, listWords, short, show, type Token, type Unit } from './text.ts';
import type { Action, Answer, Value } from './types.ts';
import { colourOf } from './words.ts';

/**
 * Where each LED colour starts to conduct in Anu's simulator, volts. Copied from its engine (LED_VF in
 * packages/sim/vendor/bredbord/engine/parts.ts); a test fails when the two differ.
 */
export const LED_VOLTS: Readonly<Record<string, number>> = { red: 1.64, yellow: 2.0, green: 2.1, blue: 2.9, white: 2.9 };
export const LED_SOURCE: Source = {
  for: 'where each LED colour starts to conduct: red 1.64 V, yellow 2 V, green 2.1 V, blue 2.9 V, white 2.9 V. At normal currents it is 0.1 to 0.2 V more',
  title: "The LED model of Anu's simulator engine (Bredbord)",
};
/** When no LED current is given, the result is shown for both of these, amps. */
const LED_AMPS = [0.02, 0.01] as const;

const OHM: Source = { for: 'V = I × R and P = V × I', title: "Ohm's law and the definition of electrical power" };
const E12_SOURCE: Source = { for: 'the E12 values: 10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82', title: 'IEC 60063, preferred number series for resistors and capacitors' };
const BANDS: Source = { for: 'the colour of each digit, multiplier and tolerance', title: 'IEC 60062, marking codes for resistors and capacitors' };
const TIMER: Source = {
  for: 'f = 1.44 / ((RA + 2 RB) × C), high for 0.693 × (RA + RB) × C, low for 0.693 × RB × C, one pulse of 1.1 × R × C',
  title: 'Texas Instruments LM555 datasheet (SNAS548)',
  url: 'https://www.ti.com/lit/ds/symlink/lm555.pdf',
};
const RC: Source = { for: 'τ = R × C and f = 1 / (2π × R × C)', title: 'A capacitor charging through a resistor: its current is its capacitance × the rate of change of its voltage' };
const OP_AMP: Source = { for: 'gain = 1 + Rf / R1, or −Rf / R1 when inverting', title: 'An ideal op-amp with feedback: its two inputs settle at the same voltage' };
const JOINED: Source = { for: 'series and parallel rules', title: "Ohm's law and Kirchhoff's laws: parts in series share their current, parts in parallel share their voltage" };
const PREFIX: Source = { for: 'k, M, m, µ, n, p, and a letter in the place of the decimal point (4k7)', title: 'SI prefixes, and IEC 60062 letter codes for values' };

/**
 * Where extra-low voltage ends, volts: 50 V AC and 120 V DC. Only a question that says "DC" gets the higher one.
 * Above it a circuit is not for a breadboard.
 */
const TOUCH_VOLTS = { ac: 50, dc: 120 } as const;
const SHOCK: Source = { for: 'where extra-low voltage ends: 50 V AC, or 120 V DC without ripple', title: 'IEC 61140, Protection against electric shock: common aspects for installations and equipment' };
const isDanger = (asked: Asked, volts: number): boolean => Math.abs(volts) > (asked.said('dc') && !asked.said('ac') ? TOUCH_VOLTS.dc : TOUCH_VOLTS.ac);
/** What is said of a voltage that is dangerous to touch. Without a number: the mains. */
const danger = (volts?: number): string =>
  `Danger: ${volts === undefined ? 'mains voltage' : show(Math.abs(volts), 'V')} can give a deadly electric shock. Only up to ${TOUCH_VOLTS.ac} V AC or ${TOUCH_VOLTS.dc} V DC counts as extra-low voltage.`;

const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

/** The first E12 value that is not smaller. */
function e12AtLeast(ohms: number): number {
  const decade = Math.floor(Math.log10(ohms)) - 1;
  for (const power of [decade, decade + 1]) {
    for (const base of E12) {
      const candidate = Number(`${base}e${power}`);
      if (candidate >= ohms * (1 - 1e-9)) return candidate;
    }
  }
  return ohms;
}

/** Words that fit every calculation. */
const ALWAYS = ['value', 'formula', 'how', 'mean'];
/** Names people give to the values of a formula. They say nothing that the units do not. */
const LABELS = new Set(['r1', 'r2', 'r3', 'ra', 'rb', 'r', 'c', 'c1', 'l', 'vin', 'vs', 'vcc', 'v', 'p', 'rl']);

const fits = (asked: Asked, allowed: readonly string[], also: (t: Token) => boolean = () => false): boolean =>
  asked.rest([...ALWAYS, ...allowed], (t) => t.quantity !== undefined || LABELS.has(t.text) || also(t)).length === 0;

/**
 * "r2 is 4k7 and r1 is 10k": the names decide which is which. Without names it is the order they were written in.
 * Null when only some are named, or two have the same name: then nothing is certain.
 */
function inOrder(asked: Asked, given: readonly Given[], names: readonly (readonly string[])[]): Given[] | null {
  const place = (g: Given): number => names.findIndex((n) => n.includes(asked.words[g.at - 1]?.text ?? ''));
  const places = given.map(place);
  if (places.every((p) => p < 0)) return [...given];
  if (places.some((p) => p < 0) || new Set(places).size !== places.length) return null;
  return [...given].sort((a, b) => place(a) - place(b));
}
const UNSURE = 'I am not sure which resistor is which. Name both, as in “R1 10k, R2 4k7”, or name neither: then the first one you write is R1.';

const of = (given: readonly Given[], unit: Unit): Given[] => given.filter((g) => g.unit === unit);
const noValues = (asked: Asked): boolean => asked.words.every((t) => !t.quantity);

const NAMES: Readonly<Record<Unit, string>> = { V: 'a voltage', A: 'a current', 'Ω': 'a resistance', F: 'a capacitance', H: 'an inductance', Hz: 'a frequency', W: 'a power', s: 'a time', '%': 'a percentage' };
/** "a capacitance (100 nF)" for the values that a calculation has no use for. */
const strangers = (given: readonly Given[], wanted: readonly Unit[]): string | null => {
  const others = given.filter((g) => !wanted.includes(g.unit));
  return others.length ? listWords(others.map((g) => `${NAMES[g.unit]} (${g.text})`)) : null;
};

const place = (asked: Asked, type: string): Action[] => {
  const def = asked.known.parts.find((p) => p.type === type);
  return def ? [{ do: 'place', type, label: `Put ${article(def.name)} ${def.name} on the circuit` }] : [];
};
const examples = (asked: Asked, type: string): Action[] =>
  (asked.known.examples ?? [])
    .filter((x) => x.types.includes(type))
    .slice(0, 1)
    .map((x) => ({ do: 'example', id: x.id, label: `Open the example “${x.name}”` }));

// ── Ohm's law and power ────────────────────────────────────────────────

const ohm = (asked: Asked): Answer | null => {
  const title = "Ohm's law";
  if (!asked.has('ohmslaw') && !(asked.has('current', 'voltage', 'resistance', 'power') && asked.words.some((t) => t.quantity && !t.quantity.bare))) return null;
  if (!fits(asked, ['ohmslaw', 'current', 'voltage', 'resistance', 'power', 'resistor', 'load', 'supply', 'connect', 'circuit'])) return null;
  const steps = ['V = I × R', 'P = V × I'];
  if (noValues(asked))
    return answer('sum', {
      title,
      text: 'Voltage = current × resistance: V = I × R. Power = voltage × current: P = V × I. Give me two of these four values and I work out the other two.',
      steps,
      sources: [OHM],
      related: ['What is the current through 220 ohm at 5 V?', 'What is the power of 1k at 9 V?'],
    });
  if (asked.unclear.length || asked.bare.length) return cannot('sum', { title, text: unclearText([...asked.unclear, ...asked.bare]), steps });
  const { given } = asked;
  const odd = strangers(given, ['V', 'A', 'Ω', 'W']);
  if (odd) return cannot('sum', { title, text: `Ohm's law works with volts, amps, ohms and watts. You gave ${odd}.`, steps });
  const [v, i, r, p] = [of(given, 'V'), of(given, 'A'), of(given, 'Ω'), of(given, 'W')];
  const twice = [v, i, r, p].find((list) => list.length > 1);
  if (twice) return cannot('sum', { title, text: `You gave two values of the same kind: ${listWords(twice.map((g) => g.text))}. I need two different ones of voltage, current, resistance and power.`, steps });
  if (given.length < 2) return cannot('sum', { title, text: `I need two of these four: voltage, current, resistance and power. You gave only ${NAMES[given[0]!.unit]} (${given[0]!.text}).`, steps, related: [`What is the current through ${r[0]?.text ?? '220 Ω'} at 5 V?`] });
  if (given.length > 2) return cannot('sum', { title, text: 'Two values are enough, and with three they may not fit each other. Give me only two.', steps });
  let [V, I, R, P] = [v[0]?.value, i[0]?.value, r[0]?.value, p[0]?.value];
  if ((R !== undefined && R < 0) || (P !== undefined && P < 0)) return cannot('sum', { title, text: 'A resistance and a power cannot be below zero.', steps });
  const how: string[] = [];
  const say = (line: string): void => void how.push(line);
  if (V !== undefined && I !== undefined) {
    if (I === 0) return cannot('sum', { title, text: 'With a current of 0 A the resistance has no limit: nothing is connected.', steps });
    [R, P] = [V / I, V * I];
    say(`R = V / I = ${show(V, 'V')} / ${show(I, 'A')} = ${show(R, 'Ω')}`);
    say(`P = V × I = ${show(V, 'V')} × ${show(I, 'A')} = ${show(P, 'W')}`);
  } else if (V !== undefined && R !== undefined) {
    if (R === 0) return cannot('sum', { title, text: 'With 0 Ω nothing limits the current: that is a short circuit.', steps });
    [I, P] = [V / R, (V * V) / R];
    say(`I = V / R = ${show(V, 'V')} / ${show(R, 'Ω')} = ${show(I, 'A')}`);
    say(`P = V × I = ${show(V, 'V')} × ${show(I, 'A')} = ${show(P, 'W')}`);
  } else if (I !== undefined && R !== undefined) {
    [V, P] = [I * R, I * I * R];
    say(`V = I × R = ${show(I, 'A')} × ${show(R, 'Ω')} = ${show(V, 'V')}`);
    say(`P = V × I = ${show(V, 'V')} × ${show(I, 'A')} = ${show(P, 'W')}`);
  } else if (P !== undefined && V !== undefined) {
    if (V === 0 || P === 0) return cannot('sum', { title, text: 'With 0 V or 0 W there is nothing to work out.', steps });
    [I, R] = [P / V, (V * V) / P];
    say(`I = P / V = ${show(P, 'W')} / ${show(V, 'V')} = ${show(I, 'A')}`);
    say(`R = V / I = ${show(V, 'V')} / ${show(I, 'A')} = ${show(R, 'Ω')}`);
  } else if (P !== undefined && I !== undefined) {
    if (I === 0 || P === 0) return cannot('sum', { title, text: 'With 0 A or 0 W there is nothing to work out.', steps });
    [V, R] = [P / I, P / (I * I)];
    say(`V = P / I = ${show(P, 'W')} / ${show(I, 'A')} = ${show(V, 'V')}`);
    say(`R = V / I = ${show(V, 'V')} / ${show(I, 'A')} = ${show(R, 'Ω')}`);
  } else if (P !== undefined && R !== undefined) {
    if (R === 0) return cannot('sum', { title, text: 'With 0 Ω nothing limits the current: that is a short circuit.', steps });
    [V, I] = [Math.sqrt(P * R), Math.sqrt(P / R)];
    say(`V = √(P × R) = √(${show(P, 'W')} × ${show(R, 'Ω')}) = ${show(V, 'V')}`);
    say(`I = V / R = ${show(V, 'V')} / ${show(R, 'Ω')} = ${show(I, 'A')}`);
  }
  const all: readonly (readonly [concept: string, was: Given | undefined, v: Value])[] = [
    ['current', i[0], value('amps', 'Current', I!, 'A')],
    ['voltage', v[0], value('volts', 'Voltage', V!, 'V')],
    ['resistance', r[0], value('ohms', 'Resistance', R!, 'Ω')],
    ['power', p[0], value('watts', 'Power', P!, 'W')],
  ];
  const found = all.filter(([, was]) => !was);
  // The one that was asked for comes first.
  const values = [...found.filter(([concept]) => asked.has(concept)), ...found.filter(([concept]) => !asked.has(concept))].map(([, , v]) => v);
  if (values.some((v) => !Number.isFinite(v.number))) return cannot('sum', { title, text: 'These two values do not give a result.', steps });
  const shock = isDanger(asked, V!);
  return answer('sum', {
    title,
    text: `The ${values.map((v) => `${v.name.toLowerCase()} is ${v.text}`).join(', and the ')}.${shock ? ` ${danger(V!)} Do not build this on a breadboard.` : ''}`,
    values,
    steps: how,
    sources: [OHM, ...(shock ? [SHOCK] : [])],
  });
};

// ── The resistor for an LED ────────────────────────────────────────────

const ledResistor = (asked: Asked): Answer | null => {
  const title = 'Resistor for an LED';
  if (!asked.has('led') || !asked.has('resistor', 'resistance')) return null;
  // "How many resistors and LEDs do I have" counts parts. With a value it asks for the resistor after all.
  const counted = asked.all.slice(asked.all.findIndex((t) => t.text === 'howmany' || t.text === 'kitne') + 1).find((t) => !t.filler);
  if (asked.said('howmany', 'kitne') && (counted?.concept === 'resistor' || counted?.concept === 'led') && !asked.given.length) return null;
  if (!fits(asked, ['led', 'resistor', 'resistance', 'colour', 'supply', 'forward', 'voltage', 'current', 'series'])) return null;
  const steps = ['R = (supply voltage − LED voltage) / LED current'];
  const related = ['What resistor for a red LED on 5 V?', 'What resistor for a blue LED on 9 V at 10 mA?'];
  const known = listWords(Object.keys(LED_VOLTS));
  if (asked.unclear.length || asked.bare.length) return cannot('sum', { title, text: unclearText([...asked.unclear, ...asked.bare]), steps });
  const { given } = asked;
  const odd = strangers(given, ['V', 'A']);
  const [volts, amps] = [of(given, 'V'), of(given, 'A')];
  const colours = [...new Set(asked.words.filter((t) => t.concept === 'colour').map((t) => colourOf(t.text)))];
  // Mains voltage gets a warning and no recipe: a resistor does not make it safe.
  const noRecipe = (volts?: number): Answer => cannot('sum', { title, text: `${danger(volts)} I give no resistor for this. Light an LED from a low voltage only, such as 5 V, 9 V or 12 V.`, sources: [SHOCK], related });
  if (asked.said('mains')) return noRecipe();
  if (!volts.length) return cannot('sum', { title, text: `I need the supply voltage${odd ? `, not ${odd}` : ''}. And the colour of the LED (${known}) or its forward voltage.`, steps, related });
  if (odd) return cannot('sum', { title, text: `I need the supply voltage, and I can use the LED's forward voltage and its current. You gave ${odd}.`, steps, related });
  if (volts.length > 2 || amps.length > 1 || colours.length > 1) return cannot('sum', { title, text: 'I can work this out for one LED, one supply voltage and one current at a time.', steps, related });
  const colour = colours[0];
  const sorted = [...volts].sort((a, b) => b.value - a.value);
  const supply = sorted[0]!.value;
  if (isDanger(asked, supply)) return noRecipe(supply);
  let led: number;
  let ledSource: Source;
  let ledWords: string;
  if (sorted[1]) {
    // Two voltages: the lower one is the LED's own only when the question says so, or when it could be one and no
    // colour says another. "A red LED on 5 V and 12 V" names two supplies.
    const could = colour === undefined && sorted[1].value <= Math.max(...Object.values(LED_VOLTS));
    if (!asked.has('forward') && !could) {
      return cannot('sum', {
        title,
        text: `You gave two voltages, ${sorted[1].text} and ${sorted[0]!.text}. I do not know if both are supply voltages, or if ${sorted[1].text} is the LED's own voltage. Ask for one supply voltage at a time, or write “forward voltage ${sorted[1].text}”.`,
        steps,
        related,
      });
    }
    led = sorted[1].value;
    ledSource = { for: `the LED's forward voltage of ${show(led, 'V')}`, title: 'The value in your question' };
    ledWords = `the LED voltage you gave, ${show(led, 'V')}`;
    if (led === supply) return cannot('sum', { title, text: `The supply and the LED both have ${show(supply, 'V')}, so nothing is left for a resistor and no current flows.`, steps });
  } else if (colour === undefined) {
    return cannot('sum', { title, text: `Tell me the colour of the LED (${known}) or its forward voltage, for example “2 V LED”.`, steps, related });
  } else if (!Object.hasOwn(LED_VOLTS, colour)) {
    return cannot('sum', { title, text: `I have LED voltages for ${known} LEDs only. For ${colour}, give me its forward voltage from its datasheet.`, steps, related });
  } else {
    led = LED_VOLTS[colour]!;
    ledSource = LED_SOURCE;
    ledWords = `${show(led, 'V')} for a ${colour} LED: where it starts to conduct in Anu's simulator`;
  }
  if (led <= 0 || supply <= 0) return cannot('sum', { title, text: 'The voltages must be above zero.', steps });
  if (supply <= led) return cannot('sum', { title, text: `${show(supply, 'V')} is not enough: this LED needs about ${show(led, 'V')} before it lights at all. Use a higher supply voltage.`, steps });
  if (amps[0] && amps[0].value <= 0) return cannot('sum', { title, text: 'The LED current must be above zero, for example 10 mA or 20 mA.', steps });
  const left = supply - led;
  const rows = (amps[0] ? [amps[0].value] : LED_AMPS).map((wanted) => {
    const exact = left / wanted;
    const resistor = e12AtLeast(exact);
    return { wanted, exact, resistor, current: left / resistor, power: (left * left) / resistor };
  });
  const [first, second] = rows as [(typeof rows)[number], (typeof rows)[number] | undefined];
  const values: Value[] = [
    value('resistor', amps[0] ? 'Resistor (E12)' : `Resistor (E12) for ${show(first.wanted, 'A')}`, first.resistor, 'Ω'),
    value('exact', 'Exact value', first.exact, 'Ω'),
    value('current', 'Current with this resistor', first.current, 'A'),
    value('power', 'Heat in the resistor', first.power, 'W'),
    ...(second ? [value('resistor-10mA', `Resistor (E12) for ${show(second.wanted, 'A')}`, second.resistor, 'Ω'), value('current-10mA', 'Current with that one', second.current, 'A')] : []),
  ];
  return answer('sum', {
    title,
    text:
      `Put ${show(first.resistor, 'Ω')} in series with the LED. Then ${show(first.current, 'A')} flows, and the resistor turns ${show(first.power, 'W')} into heat.` +
      (second ? ` You gave no LED current, so this is for ${show(first.wanted, 'A')}. For ${show(second.wanted, 'A')}, use ${show(second.resistor, 'Ω')}.` : '') +
      ` I used ${ledWords}.`,
    values,
    steps: [
      ...steps,
      `Left for the resistor: ${show(supply, 'V')} − ${show(led, 'V')} = ${show(left, 'V')}`,
      `R = ${show(left, 'V')} / ${show(first.wanted, 'A')} = ${show(first.exact, 'Ω')}`,
      `The first E12 value that is not smaller: ${show(first.resistor, 'Ω')}`,
      `Current with it: ${show(left, 'V')} / ${show(first.resistor, 'Ω')} = ${show(first.current, 'A')}`,
      `Heat in it: ${show(left, 'V')} × ${show(first.current, 'A')} = ${show(first.power, 'W')}`,
    ],
    sources: [OHM, ledSource, E12_SOURCE, ...(second ? [{ for: 'the two LED currents, 20 mA and 10 mA', title: "Examples chosen by Anu. The datasheet of your LED gives its own current" }] : [])],
    actions: [...examples(asked, 'led'), ...place(asked, 'led'), ...place(asked, 'resistor')],
  });
};

// ── Voltage divider ────────────────────────────────────────────────────

const divider = (asked: Asked): Answer | null => {
  const title = 'Voltage divider';
  // Without the word "divider": the output voltage of one voltage and two resistors.
  const shaped = asked.has('output') && of(asked.given, 'V').length === 1 && of(asked.given, 'Ω').length === 2;
  if (!asked.has('divider') && !shaped) return null;
  if (!fits(asked, ['divider', 'voltage', 'output', 'input', 'resistor', 'resistance', 'supply', 'current'])) return null;
  const steps = ['Vout = Vin × R2 / (R1 + R2)', 'R1 is on the supply side, R2 on the ground side. Vout is across R2.'];
  const related = ['Voltage divider 9 V, 10k and 4k7'];
  if (noValues(asked))
    return answer('sum', { title, text: 'Two resistors in series share a voltage. The output is taken across the second one: Vout = Vin × R2 / (R1 + R2). Give me the supply voltage and the two resistors, and I work it out.', steps, sources: [OHM], related });
  if (asked.unclear.length || asked.bare.length) return cannot('sum', { title, text: unclearText([...asked.unclear, ...asked.bare]), steps });
  const { given } = asked;
  const odd = strangers(given, ['V', 'Ω']);
  if (odd) return cannot('sum', { title, text: `A voltage divider is two resistors on one supply voltage. You gave ${odd}.`, steps, related });
  const [volts, ohms] = [of(given, 'V'), of(given, 'Ω')];
  if (volts.length !== 1 || ohms.length !== 2) return cannot('sum', { title, text: `I need one supply voltage and two resistors. You gave ${count(volts.length, 'voltage')} and ${count(ohms.length, 'resistor')}.`, steps, related });
  const ordered = inOrder(asked, ohms, [['r1'], ['r2']]);
  if (!ordered) return cannot('sum', { title, text: UNSURE, steps, related });
  const [vin, r1, r2] = [volts[0]!.value, ordered[0]!.value, ordered[1]!.value];
  if (r1 < 0 || r2 < 0 || r1 + r2 === 0) return cannot('sum', { title, text: 'The two resistors must be above 0 Ω together, or nothing limits the current.', steps });
  const [out, top, amps] = [(vin * r2) / (r1 + r2), (vin * r1) / (r1 + r2), vin / (r1 + r2)];
  const shock = isDanger(asked, vin);
  return answer('sum', {
    title,
    text: `Across R2 (${show(r2, 'Ω')}, on the ground side) there are ${show(out, 'V')}, and across R1 (${show(r1, 'Ω')}, on the supply side) ${show(top, 'V')}.${ordered[0] === ohms[0] && !LABELS.has(asked.words[ohms[0]!.at - 1]?.text ?? '') ? ' I took the first resistor you wrote as R1.' : ''} ${show(amps, 'A')} flows through both, as long as nothing else is connected to the middle.${shock ? ` ${danger(vin)} Two resistors do not make it safe to touch: do not build this on a breadboard.` : ''}`,
    values: [value('out', `Output, across R2 (${show(r2, 'Ω')})`, out, 'V'), value('top', `Across R1 (${show(r1, 'Ω')})`, top, 'V'), value('amps', 'Current through both', amps, 'A')],
    steps: [...steps, `Vout = ${show(vin, 'V')} × ${show(r2, 'Ω')} / (${show(r1, 'Ω')} + ${show(r2, 'Ω')}) = ${show(out, 'V')}`, `I = ${show(vin, 'V')} / (${show(r1, 'Ω')} + ${show(r2, 'Ω')}) = ${show(amps, 'A')}`],
    sources: [OHM, ...(shock ? [SHOCK] : [])],
    actions: place(asked, 'resistor'),
  });
};

const count = (n: number, what: string): string => `${n === 0 ? 'no' : n} ${what}${n === 1 ? '' : 's'}`;

// ── RC: time constant and cut-off frequency ────────────────────────────

const rc = (asked: Asked): Answer | null => {
  const title = 'Resistor and capacitor (RC)';
  const has = asked.has('rc', 'cutoff') || (asked.has('filter') && !noValues(asked)) || (asked.has('charge') && asked.has('capacitor'));
  if (!has) return null;
  if (!fits(asked, ['rc', 'time', 'cutoff', 'filter', 'charge', 'frequency', 'capacitor', 'resistor', 'resistance'])) return null;
  const steps = ['τ = R × C', 'f = 1 / (2π × R × C)'];
  const related = ['RC time constant of 10k and 100n', 'Cut-off frequency of 4k7 and 10 nF'];
  if (noValues(asked))
    return answer('sum', {
      title,
      text: 'A capacitor fills through a resistor in a time set by both: the time constant τ = R × C. As a filter, the same two parts have the cut-off frequency f = 1 / (2π × R × C). Give me a resistance and a capacitance.',
      steps,
      sources: [RC],
      related,
    });
  if (asked.unclear.length || asked.bare.length) return cannot('sum', { title, text: unclearText([...asked.unclear, ...asked.bare]), steps });
  const { given } = asked;
  const odd = strangers(given, ['Ω', 'F']);
  if (odd) return cannot('sum', { title, text: `This needs a resistance and a capacitance. You gave ${odd}.`, steps, related });
  const [ohms, farads] = [of(given, 'Ω'), of(given, 'F')];
  if (ohms.length !== 1 || farads.length !== 1) return cannot('sum', { title, text: `I need one resistance and one capacitance. You gave ${count(ohms.length, 'resistance')} and ${count(farads.length, 'capacitance')}.`, steps, related });
  const [r, c] = [ohms[0]!.value, farads[0]!.value];
  if (r <= 0 || c <= 0) return cannot('sum', { title, text: 'The resistance and the capacitance must be above zero.', steps });
  const tau = r * c;
  const cutoff = 1 / (2 * Math.PI * tau);
  const asFilter = asked.has('cutoff', 'filter', 'frequency');
  const values = [value('tau', 'Time constant τ', tau, 's'), value('cutoff', 'Cut-off frequency', cutoff, 'Hz'), value('five', 'Full or empty to within 1 %, after 5 τ', 5 * tau, 's')];
  return answer('sum', {
    title,
    text: asFilter
      ? `The cut-off frequency is ${show(cutoff, 'Hz')}. The time constant is ${show(tau, 's')}.`
      : `The time constant is ${show(tau, 's')}: after that time the capacitor has 63 % of the way behind it. After five of them, ${show(5 * tau, 's')}, it is full or empty to within 1 %.`,
    values: asFilter ? [values[1]!, values[0]!, values[2]!] : values,
    steps: [...steps, `τ = ${show(r, 'Ω')} × ${show(c, 'F')} = ${show(tau, 's')}`, `f = 1 / (2π × ${show(tau, 's')}) = ${show(cutoff, 'Hz')}`, '1 − e^−1 = 63 %, and 1 − e^−5 = 99.3 %'],
    sources: [RC],
    actions: examples(asked, 'capacitor'),
  });
};

// ── 555 timer ──────────────────────────────────────────────────────────

const is555 = (t: Token): boolean => t.concept === 't555' || (t.quantity?.bare === true && t.raw === '555');

const timer = (asked: Asked): Answer | null => {
  const title = '555 timer';
  if (!asked.words.some(is555)) return null;
  const values = asked.words.some((t) => t.quantity && !is555(t));
  if (!values && !asked.has('frequency', 'period', 'pulse', 'duty', 'astable', 'monostable', 'formula')) return null;
  if (!fits(asked, ['t555', 'timer', 'frequency', 'period', 'pulse', 'duty', 'astable', 'monostable', 'resistor', 'capacitor', 'time'])) return null;
  const steps = ['Blinking (astable): f = 1.44 / ((R1 + 2 × R2) × C)', 'One pulse (monostable): t = 1.1 × R × C'];
  const related = ['555 frequency with 1k, 10k and 10 µF', '555 monostable with 100k and 10 µF'];
  const actions = [...examples(asked, '555'), ...place(asked, '555')];
  if (!values)
    return answer('sum', {
      title,
      text: 'A 555 that blinks by itself (astable) has two resistors and a capacitor: f = 1.44 / ((R1 + 2 × R2) × C). R1 goes from the supply to pin DIS, R2 from DIS to THR and TRIG, and C from there to ground. For one pulse (monostable): t = 1.1 × R × C.',
      steps,
      sources: [TIMER],
      actions,
      related,
    });
  const strange = [...asked.unclear, ...asked.bare.filter((t) => !is555(t))];
  if (strange.length) return cannot('sum', { title, text: unclearText(strange), steps });
  const { given } = asked;
  const odd = strangers(given, ['Ω', 'F']);
  if (odd) return cannot('sum', { title, text: `A 555 is set by resistors and a capacitor. You gave ${odd}.`, steps, related });
  const [ohms, farads] = [of(given, 'Ω'), of(given, 'F')];
  if (given.some((g) => g.value <= 0)) return cannot('sum', { title, text: 'The resistors and the capacitor must be above zero.', steps });
  const once = asked.has('monostable', 'pulse');
  if (farads.length === 1 && ohms.length === 1 && once) {
    const pulse = 1.1 * ohms[0]!.value * farads[0]!.value;
    return answer('sum', {
      title: '555 timer, one pulse',
      text: `The pulse lasts ${show(pulse, 's')}.`,
      values: [value('pulse', 'Length of the pulse', pulse, 's')],
      steps: [steps[1]!, `t = 1.1 × ${ohms[0]!.text} × ${farads[0]!.text} = ${show(pulse, 's')}`],
      sources: [TIMER],
      actions,
    });
  }
  if (farads.length === 1 && ohms.length === 2 && !asked.has('monostable')) {
    const ordered = inOrder(asked, ohms, [['r1', 'ra'], ['r2', 'rb']]);
    if (!ordered) return cannot('sum', { title, text: UNSURE, steps, related });
    [ohms[0], ohms[1]] = [ordered[0]!, ordered[1]!];
    const [r1, r2, c] = [ohms[0].value, ohms[1].value, farads[0]!.value];
    const hertz = 1.44 / ((r1 + 2 * r2) * c);
    const [high, low] = [0.693 * (r1 + r2) * c, 0.693 * r2 * c];
    const duty = (100 * (r1 + r2)) / (r1 + 2 * r2);
    return answer('sum', {
      title: '555 timer, blinking',
      text: `It switches on and off ${short(hertz)} times a second (${show(hertz, 'Hz')}): on for ${show(high, 's')} and off for ${show(low, 's')}. I took ${ohms[0]!.text} as R1 (supply to DIS) and ${ohms[1]!.text} as R2 (DIS to THR and TRIG).`,
      values: [
        value('hertz', 'Frequency', hertz, 'Hz'),
        value('period', 'One whole cycle', high + low, 's'),
        value('high', 'Output high for', high, 's'),
        value('low', 'Output low for', low, 's'),
        value('duty', 'Share of the time it is high', duty, '%'),
      ],
      steps: [
        steps[0]!,
        `f = 1.44 / ((${ohms[0]!.text} + 2 × ${ohms[1]!.text}) × ${farads[0]!.text}) = ${show(hertz, 'Hz')}`,
        `High: 0.693 × (R1 + R2) × C = ${show(high, 's')}`,
        `Low: 0.693 × R2 × C = ${show(low, 's')}`,
      ],
      sources: [TIMER],
      actions,
    });
  }
  return cannot('sum', {
    title,
    text: `A 555 that blinks needs two resistors and one capacitor. For one pulse, say “555 monostable” and give one resistor and one capacitor. You gave ${count(ohms.length, 'resistor')} and ${count(farads.length, 'capacitor')}.`,
    steps,
    related,
  });
};

// ── Op-amp gain ────────────────────────────────────────────────────────

const gain = (asked: Asked): Answer | null => {
  const title = 'Gain of an op-amp';
  const chip = (t: Token): boolean => t.text === 'lm358';
  if (!asked.has('gain')) return null;
  if (!asked.has('opamp', 'inverting', 'noninverting', 'rf', 'rin') && !asked.words.some((t) => chip(t) || (t.quantity && !t.quantity.bare))) return null;
  if (!fits(asked, ['gain', 'opamp', 'inverting', 'noninverting', 'rf', 'rin', 'resistor'], chip)) return null;
  const steps = ['Non-inverting: gain = 1 + Rf / R1', 'Inverting: gain = −Rf / R1'];
  const related = ['Gain of a non-inverting amplifier with 10k and 1k'];
  const actions = [...examples(asked, 'lm358'), ...place(asked, 'lm358')];
  if (noValues(asked))
    return answer('sum', {
      title,
      text: 'Two resistors set the gain. Rf goes from the output back to the − input. In a non-inverting amplifier R1 goes from the − input to ground, and the gain is 1 + Rf / R1. In an inverting amplifier the signal comes in through R1, and the gain is −Rf / R1.',
      steps,
      sources: [OP_AMP],
      actions,
      related,
    });
  if (asked.unclear.length || asked.bare.length) return cannot('sum', { title, text: unclearText([...asked.unclear, ...asked.bare]), steps });
  const { given } = asked;
  const odd = strangers(given, ['Ω']);
  if (odd) return cannot('sum', { title, text: `The gain is set by two resistors. You gave ${odd}.`, steps, related });
  if (given.length !== 2) return cannot('sum', { title, text: `I need two resistors: the feedback resistor Rf and R1. You gave ${count(given.length, 'resistor')}.`, steps, related });
  // "rf 10k" and "r1 1k" say which is which. Without names, the first is the feedback resistor.
  const role = (g: Given): 'f' | '1' | undefined => {
    const before = asked.words[g.at - 1];
    return before?.concept === 'rf' ? 'f' : before?.concept === 'rin' || before?.text === 'r1' ? '1' : undefined;
  };
  const [a, b] = [given[0]!, given[1]!];
  const named = role(a) !== undefined && role(b) !== undefined && role(a) !== role(b);
  const [rf, r1] = named && role(a) === '1' ? [b, a] : [a, b];
  if (rf.value < 0 || r1.value <= 0) return cannot('sum', { title, text: 'R1 must be above 0 Ω, and Rf cannot be below zero.', steps });
  const [plain, turned] = [1 + rf.value / r1.value, -rf.value / r1.value];
  const both = asked.has('noninverting') === asked.has('inverting');
  const values = [
    ...(both || asked.has('noninverting') ? [{ id: 'gain', name: 'Gain, non-inverting', text: short(plain), number: plain, unit: '' }] : []),
    ...(both || asked.has('inverting') ? [{ id: 'gain-inverting', name: 'Gain, inverting', text: short(turned), number: turned, unit: '' }] : []),
  ];
  return answer('sum', {
    title,
    text:
      `${values.map((v) => `${capital(v.name.replace('Gain, ', ''))}: the output is ${v.text} times the input`).join('. ')}. ` +
      `I took ${rf.text} as the feedback resistor Rf (output to − input) and ${r1.text} as R1${named ? '' : ', in the order you wrote them'}.`,
    values,
    steps: [...steps, `Rf / R1 = ${rf.text} / ${r1.text} = ${short(rf.value / r1.value)}`],
    sources: [OP_AMP],
    actions,
  });
};

// ── Resistor colour code ───────────────────────────────────────────────

const DIGITS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
const MULTIPLIERS: Readonly<Record<string, number>> = { ...Object.fromEntries(DIGITS.map((c, i) => [c, i])), gold: -1, silver: -2 };
/** Only the tolerance colours that every edition of the standard gives the same meaning. */
const TOLERANCES: Readonly<Record<string, number>> = { brown: 1, red: 2, green: 0.5, blue: 0.25, violet: 0.1, gold: 5, silver: 10 };

const fromBands = (asked: Asked): Answer | null => {
  const title = 'Resistor colour code';
  const colours = asked.words.filter((t) => t.concept === 'colour').map((t) => colourOf(t.text));
  if (colours.length < 3 || asked.has('led')) return null;
  // "4 band resistor": the number of bands may be said, and must then be right.
  const said = asked.words.filter((t, at) => t.quantity?.bare && asked.words[at + 1]?.concept === 'colourcode');
  if (asked.rest(['colour', 'colourcode', 'resistor', 'resistance', 'value', 'mean'], (t) => said.includes(t)).length) return null;
  const steps = ['3 bands: digit, digit, multiplier', '4 bands: digit, digit, multiplier, tolerance', '5 bands: digit, digit, digit, multiplier, tolerance'];
  if (colours.length > 5) return cannot('sum', { title, text: 'I can read resistors with 3, 4 or 5 bands.', steps });
  if (said.some((t) => t.quantity!.value !== colours.length)) return cannot('sum', { title, text: `You wrote ${said[0]!.raw} bands, but gave ${colours.length} colours: ${listWords(colours)}. Give every band, from the end where the bands are closer together.`, steps });
  const tolerance = colours.length > 3 ? colours.at(-1)! : undefined;
  const digits = colours.slice(0, colours.length === 5 ? 3 : 2);
  const multiplier = colours[digits.length]!;
  const wrong = digits.find((c) => !DIGITS.includes(c));
  if (wrong) return cannot('sum', { title, text: `${wrong} is not a digit colour: it can only be a multiplier or a tolerance band. Read the resistor from its other end.`, steps });
  if (tolerance !== undefined && !Object.hasOwn(TOLERANCES, tolerance)) return cannot('sum', { title, text: `I have no tolerance for a last band in ${tolerance}. If the resistor has ${colours.length - 1} bands, leave the last colour out. Or read it from its other end.`, steps });
  const number = Number(digits.map((c) => DIGITS.indexOf(c)).join(''));
  const ohms = Number(`${number}e${MULTIPLIERS[multiplier]!}`);
  const percent = tolerance === undefined ? undefined : TOLERANCES[tolerance]!;
  return answer('sum', {
    title,
    text: `${listWords(colours).replace(/^./, (c) => c.toUpperCase())} is ${show(ohms, 'Ω')}${percent === undefined ? '. There is no tolerance band among them.' : `, ±${short(percent)} %.`}`,
    values: [value('ohms', 'Resistance', ohms, 'Ω'), ...(percent === undefined ? [] : [{ id: 'tolerance', name: 'Tolerance', text: `±${short(percent)} %`, number: percent, unit: '%' }])],
    steps: [
      steps[colours.length - 3]!,
      `Digits: ${digits.map((c) => `${c} ${DIGITS.indexOf(c)}`).join(', ')} → ${number}`,
      `Multiplier: ${multiplier} × ${show(10 ** MULTIPLIERS[multiplier]!, '')}`,
      ...(tolerance === undefined ? [] : [`Tolerance: ${tolerance} ±${short(percent!)} %`]),
    ],
    sources: [BANDS],
  });
};

/** The digit and multiplier bands for a value with `count` digits, or null when it does not fit. */
function bandsFor(ohms: number, count: 2 | 3): string[] | null {
  const [mantissa = '', exponent = '0'] = ohms.toExponential(8).split('e');
  const digits = mantissa.replace('.', '').replace(/0+$/, '');
  if (digits.length > count) return null;
  const power = Number(exponent) - (count - 1);
  const multiplier = Object.keys(MULTIPLIERS).find((c) => MULTIPLIERS[c] === power);
  if (!multiplier) return null;
  return [...digits.padEnd(count, '0')].map((d) => DIGITS[Number(d)]!).concat(multiplier);
}

const toBands = (asked: Asked): Answer | null => {
  const title = 'Resistor colour code';
  if (!asked.has('colourcode')) return null;
  if (!fits(asked, ['colourcode', 'resistor', 'resistance'])) return null;
  const steps = ['4 bands: digit, digit, multiplier, tolerance', '5 bands: digit, digit, digit, multiplier, tolerance'];
  const related = ['Colour code of 4k7', 'What is the value of yellow violet red gold?'];
  if (noValues(asked))
    return answer('sum', {
      title,
      text: `The bands are digits, then a multiplier, then the tolerance. The digits 0 to 9 are ${listWords(DIGITS)}. As a multiplier, gold is × 0.1 and silver × 0.01. Give me a value or the colours.`,
      steps,
      sources: [BANDS],
      related,
    });
  if (asked.unclear.length) return cannot('sum', { title, text: unclearText(asked.unclear), steps });
  // A number without a unit can only be ohms here.
  const ohmsGiven = asked.words.flatMap((t) => (t.quantity && (t.quantity.bare || (t.quantity.unit ?? t.quantity.likely) === 'Ω') ? [t.quantity.value] : []));
  const percents = asked.given.filter((g) => g.unit === '%');
  const odd = strangers(asked.given, ['Ω', '%']);
  if (odd) return cannot('sum', { title, text: `The colour code is for resistors. You gave ${odd}.`, steps, related });
  if (ohmsGiven.length !== 1 || percents.length > 1) return cannot('sum', { title, text: 'Give me one resistor value, for example “colour code of 4k7”.', steps, related });
  const ohms = ohmsGiven[0]!;
  if (ohms <= 0) return cannot('sum', { title, text: 'A resistor with bands has a value above 0 Ω.', steps });
  const percent = percents[0]?.value;
  const last = percent === undefined ? undefined : Object.keys(TOLERANCES).find((c) => TOLERANCES[c] === percent);
  if (percent !== undefined && !last) return cannot('sum', { title, text: `I have no band colour for a tolerance of ${short(percent)} %. I know ${listWords(Object.values(TOLERANCES).sort((a, b) => a - b).map((p) => `${short(p)} %`))}.`, steps });
  const [four, five] = [bandsFor(ohms, 2), bandsFor(ohms, 3)];
  if (!four && !five) return cannot('sum', { title, text: `${show(ohms, 'Ω', 8)} cannot be shown with bands: it needs more than three digits, or it is too big or too small.`, steps });
  const withLast = (bands: string[]): string => [...bands, ...(last ? [last] : [])].join(', ');
  return answer('sum', {
    title,
    text:
      [four && `${show(ohms, 'Ω', 8)} with 4 bands: ${withLast(four)}`, five && `${four ? 'With' : `${show(ohms, 'Ω', 8)} needs`} 5 bands: ${withLast(five)}`].filter(Boolean).join('. ') +
      (last ? '.' : '. After these comes the tolerance band: gold is ±5 %, brown ±1 %.'),
    values: [...(four ? [fact('bands4', '4 bands', withLast(four))] : []), ...(five ? [fact('bands5', '5 bands', withLast(five))] : [])],
    steps,
    sources: [BANDS],
  });
};

// ── Series and parallel ────────────────────────────────────────────────

const joined = (asked: Asked): Answer | null => {
  const [series, parallel] = [asked.has('series'), asked.has('parallel')];
  if (series === parallel || asked.has('led')) return null;
  const title = series ? 'Parts in series' : 'Parts in parallel';
  if (!fits(asked, ['series', 'parallel', 'total', 'resistor', 'capacitor', 'inductor', 'resistance', 'count'])) return null;
  // "3 resistors of 1k": a number before the name of a part says how many there are.
  const counting = asked.words.filter((t, at) => t.quantity?.bare && Number.isInteger(t.quantity.value) && ['resistor', 'capacitor', 'inductor'].includes(asked.words[at + 1]?.concept ?? ''));
  const steps = ['Resistors and coils in series, capacitors in parallel: add them up', 'Resistors and coils in parallel, capacitors in series: 1 / total = 1 / first + 1 / second + …'];
  const related = ['10k and 10k in parallel', '100 nF and 220 nF in series'];
  if (noValues(asked))
    return answer('sum', {
      title,
      text: 'Resistors in series add up. In parallel their total is smaller than the smallest: 1 / R = 1 / R1 + 1 / R2. For capacitors it is the other way round: they add up in parallel. Give me the values with their units.',
      steps,
      sources: [JOINED],
      related,
    });
  const bare = asked.bare.filter((t) => !counting.includes(t));
  if (asked.unclear.length || bare.length || counting.length > 1) return cannot('sum', { title, text: unclearText([...asked.unclear, ...bare, ...counting.slice(1)]), steps });
  const many = counting[0]?.quantity?.value;
  const written = asked.given;
  if (many !== undefined && (many < 2 || many > 100 || (written.length !== 1 && written.length !== many))) return cannot('sum', { title, text: `You wrote ${many} parts, but gave ${written.length === 1 ? 'one value' : `${written.length} values`}. Give one value for all of them, or one for each.`, steps, related });
  // One value for all of them: the same part that many times.
  const given = many !== undefined && written.length === 1 ? Array.from({ length: many }, () => written[0]!) : written;
  const unit = given[0]?.unit;
  if (!unit || !['Ω', 'F', 'H'].includes(unit) || given.some((g) => g.unit !== unit)) return cannot('sum', { title, text: 'I can join resistors with resistors, capacitors with capacitors, or coils with coils. Give me values of one kind, with their units.', steps, related });
  if (given.length < 2) return cannot('sum', { title, text: `I need at least two values to join. You gave only ${given[0]!.text}.`, steps, related });
  if (given.some((g) => g.value <= 0)) return cannot('sum', { title, text: 'Every value must be above zero.', steps });
  const adds = unit === 'F' ? parallel : series;
  const total = adds ? given.reduce((sum, g) => sum + g.value, 0) : 1 / given.reduce((sum, g) => sum + 1 / g.value, 0);
  const names = given.map((g) => g.text);
  return answer('sum', {
    title,
    text: `${listWords(names)} in ${series ? 'series' : 'parallel'} are ${show(total, unit)} together.`,
    values: [value('total', 'Together', total, unit)],
    steps: [adds ? `${names.join(' + ')} = ${show(total, unit)}` : `1 / (${names.map((n) => `1 / ${n}`).join(' + ')}) = ${show(total, unit)}`],
    sources: [JOINED],
  });
};

// ── How a value is written ─────────────────────────────────────────────

const written = (asked: Asked): Answer | null => {
  const title = 'How values are written';
  const tokens = asked.words.filter((t) => t.quantity && !t.quantity.bare);
  if (tokens.length !== 1 || asked.bare.length) return null;
  const unitWords = ['resistance', 'voltage', 'current', 'power', 'capacitor', 'inductor', 'frequency'];
  if (asked.rest(['mean', 'value', ...unitWords], (t) => t === tokens[0]).length) return null;
  const token = tokens[0]!;
  const q = token.quantity!;
  if (q.doubt) return cannot('sum', { title, text: q.doubt });
  const WORDS: Readonly<Record<string, Unit>> = { resistance: 'Ω', voltage: 'V', current: 'A', power: 'W', capacitor: 'F', inductor: 'H', frequency: 'Hz' };
  const asWord = unitWords.filter((w) => asked.has(w)).map((w) => WORDS[w]!);
  // "The current through 10k" asks for more than how 10k is written.
  const own = q.unit ?? q.likely;
  if (asWord.length > 1 || (own && asWord[0] && asWord[0] !== own)) return null;
  const unit = own ?? asWord[0] ?? null;
  const plain = short(q.value, 12);
  const sure = q.unit !== null || asWord[0] !== undefined;
  // "That is 4700 Ω" helps. "That is 1e−7 F" and "220 Ω, that is 220 Ω" do not.
  const spelled = unit !== null && !plain.includes('e') && show(q.value, unit, 8) !== `${plain} ${unit}`;
  return answer('sum', {
    title,
    text: unit
      ? `${token.raw} is ${show(q.value, unit, 8)}${spelled ? `, that is ${plain} ${unit}` : ''}.${sure ? '' : ` Without a unit, a value written like this is by custom ${unit === 'Ω' ? 'a resistor' : 'a capacitor'}.`}`
      : `${token.raw} is the number ${plain}. It has no unit, so it could be amps, seconds or something else.`,
    values: [{ id: 'value', name: 'Value', text: unit ? show(q.value, unit, 8) : plain, number: q.value, ...(unit ? { unit } : {}) }],
    steps: ['k = × 1000, M = × 1 000 000, m = ÷ 1000, µ (or u) = ÷ 1 000 000, n = ÷ 1 000 000 000, p = ÷ 1 000 000 000 000', 'A letter between the digits stands where the decimal point is: 4k7 = 4.7 k, 2M2 = 2.2 M, 4R7 = 4.7 Ω'],
    sources: [PREFIX],
  });
};

/** The calculations, the most particular first. */
export const SUMS: readonly ((asked: Asked) => Answer | null)[] = [fromBands, toBands, ledResistor, divider, timer, gain, rc, joined, written, ohm];

// Questions about the circuit that is open: its parts and their values, what the simulator measures now, what is
// wrong with it, and what the last build of the code found. Nothing here is worked out again: it is read and shown.
import type { BuildIssue, Part, PartDef, Source, Warning } from '@anu/contract';
import { Meter, METER_VALUES, pinOffsets, propOf } from '@anu/contract';
import { answer, cannot, fact, value, type Asked } from './asked.ts';
import { boardNaming, boardsWithPin } from './boards.ts';
import { indexOf, nameToAsk, subjectOf } from './parts.ts';
import { article, listWords, show, wordsIn, type Token } from './text.ts';
import type { Action, Answer, Known, Value } from './types.ts';

const CIRCUIT: Source = { for: 'the parts, their values and how they are joined', title: 'The circuit that is open now' };
const liveSource = (known: Known): Source => ({ for: `what is measured, at ${show(known.live?.time ?? 0, 's')} of simulated time`, title: "Anu's simulator, for the circuit that is open now" });
const POWER: Source = { for: 'whether the power is on', title: 'The Circuit screen, as it is now' };
const CHECKS: Source = { for: 'what is wrong and what to do', title: "The checks of Anu's simulator, for the circuit that is open now" };
const COMPILER: Source = { for: 'the messages', title: 'The compiler, from your last build' };
const HINTS: Source = { for: 'the same in simple words', title: "Anu's explanations of common compiler messages" };

const LEVELS: Readonly<Record<Warning['level'], string>> = { danger: 'Danger', warn: 'Warning', info: 'Note' };
/** Problems of a build shown at once. */
const MOST_ISSUES = 5;
/** A compiler message is cut off after this many letters. */
const LONGEST = 300;

const toCircuit: Action = { do: 'go', screen: 'circuit', label: 'Go to the circuit' };

const partsOf = (known: Known): Part[] => [...(known.circuit?.parts.values() ?? [])];
const defOf = (known: Known, part: Part): PartDef | undefined => known.parts.find((d) => d.type === part.type);

/** The part with this label. Labels are compared without capitals: r1 is R1. */
const labelled = (known: Known, text: string): Part[] => partsOf(known).filter((p) => p.label.toLowerCase() === text);

/** ESP32 and LM358 look like labels, but they are names of a board and of a part. So is R3 in "Uno R3", but not alone. */
const isName = (asked: Asked, token: Token): boolean => indexOf(asked.known.parts).named.has(token.text) || boardNaming(asked).includes(token);

/** Whether a word looks like a label Anu gives: the letters of some part, then a number. R9 does, ESP32 does not. */
function likeLabel(asked: Asked, token: Token): boolean {
  if (token.quantity || !/^[a-z]{1,5}\d{1,3}$/.test(token.text) || isName(asked, token)) return false;
  const letters = token.text.replace(/\d+$/, '');
  return asked.known.parts.some((d) => d.prefix.toLowerCase() === letters);
}

/** The words of a question that are labels: of a part in the circuit, or of one that could be there. */
const labelsIn = (asked: Asked): Token[] => asked.words.filter((t) => labelled(asked.known, t.text).length > 0 || likeLabel(asked, t));

/** "There is no part called R3": said the same way wherever a label is asked for. */
function noSuchPart(known: Known, name: string): string {
  const all = partsOf(known);
  return all.length ? `There is no part called ${name} in your circuit. It has ${listWords(all.slice(0, 12).map((p) => p.label))}${all.length > 12 ? ' and more' : ''}.` : `The circuit is empty, so there is no ${name} in it.`;
}

/** A kind of part as it reads in a sentence, one or many: "resistor", "2 resistors", "one LED". */
function counted(count: number, name: string): string {
  if (count === 0) return `no ${name}`;
  if (count === 1) return `one ${name}`;
  const many = name.endsWith('s') ? name : /(ch|sh|x)$/.test(name) ? `${name}es` : /[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`;
  return `${count} ${many}`;
}

function propText(def: PartDef, part: Part): { readonly text: string; readonly values: Value[] } {
  const values = def.props.flatMap((prop): Value[] => {
    const now = propOf(def, part.props, prop.key);
    if (prop.kind === 'number') return typeof now === 'number' ? [value(prop.key, prop.label, now, prop.unit)] : [];
    if (prop.kind === 'choice') return [fact(prop.key, prop.label, prop.options.find((o) => o.value === now)?.label ?? String(now))];
    return [fact(prop.key, prop.label, now ? 'On' : 'Off')];
  });
  return { text: values.map((v) => `${v.name.toLowerCase()} ${v.text}`).join(', '), values };
}

/** What the simulator has for one part, as the details panel shows it. */
function measured(known: Known, part: Part, def: PartDef): { volts: number; amps: number; watts: number } | null {
  const { netlist, live } = known;
  const at = netlist?.parts.findIndex((p) => p.id === part.id) ?? -1;
  const net = at < 0 ? undefined : netlist!.parts[at];
  if (!live || !netlist || !net) return null;
  const first = pinOffsets(netlist).get(part.id) ?? 0;
  const voltsAt = (pin: number): number => live.volts[net.nets[pin] ?? -1] ?? NaN;
  const ampsAt = (pin: number): number => live.amps[first + pin] ?? NaN;
  const meter = (which: keyof typeof Meter): number => live.meters[at * METER_VALUES + Meter[which]] ?? NaN;
  const or = (mean: number, now: number): number => (Number.isNaN(mean) ? now : mean);
  let watts = 0;
  for (let pin = 0; pin < def.pins.length; pin++) watts += voltsAt(pin) * ampsAt(pin);
  return { volts: or(meter('meanVolts'), voltsAt(0) - voltsAt(1)), amps: Math.abs(or(meter('meanAmps'), ampsAt(0))), watts: or(meter('meanWatts'), watts) };
}

/**
 * A measured value, written as the details panel of the Circuit screen writes it: three digits, and what is too small
 * to matter is 0. So the two never seem to disagree.
 */
function seen(id: string, name: string, number: number, unit: string): Value {
  const settled = Math.abs(number) < (unit === 'V' ? 1e-6 : 1e-9) ? 0 : number;
  return { id, name, text: show(settled, unit, 3), number: settled, unit };
}

const showParts = (parts: readonly Part[]): Action[] => (parts.length ? [{ do: 'show', parts: parts.map((p) => p.id), label: `Show ${listWords(parts.slice(0, 4).map((p) => p.label))} in the circuit` }] : []);

const WANTS: Readonly<Record<string, readonly [id: 'amps' | 'volts' | 'watts', name: string, unit: string]>> = {
  current: ['amps', 'Current through', 'A'],
  voltage: ['volts', 'Voltage across', 'V'],
  power: ['watts', 'Power in', 'W'],
};

export function circuitAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  const all = partsOf(known);
  const title = 'Your circuit';

  // The whole circuit: what is in it.
  if (asked.has('circuit') && asked.has('part') && !asked.rest(['circuit', 'part', 'all', 'count']).length) {
    if (!all.length) return cannot('circuit', { title, text: 'The circuit is empty. Put parts on it first, or open an example.', actions: [toCircuit] });
    const wires = known.circuit?.wires.size ?? 0;
    return answer('circuit', {
      title,
      text: `Your circuit has ${all.length === 1 ? 'one part' : `${all.length} parts`} and ${wires === 1 ? 'one wire' : `${wires} wires`}: ${listWords(all.slice(0, 30).map((p) => p.label))}${all.length > 30 ? ' and more' : ''}.`,
      values: all.slice(0, 30).map((p) => {
        const def = defOf(known, p);
        const props = def ? propText(def, p).text : '';
        return fact(`part-${p.label.toLowerCase()}`, p.label, `${def?.name ?? p.type}${props ? `: ${props}` : ''}`);
      }),
      sources: [CIRCUIT],
      actions: [toCircuit],
    });
  }

  const labels = labelsIn(asked);
  const wants = Object.keys(WANTS).filter((c) => asked.has(c));
  const allowed = ['current', 'voltage', 'power', 'resistance', 'value', 'connect', 'circuit', 'part', 'mean', 'works', 'pins'];
  const subject = subjectOf(asked, indexOf(known.parts));
  const about = (t: Token): boolean => labels.includes(t) || (subject?.tokens.includes(t) ?? false);
  // "Is it on", "is it glowing": how a part is now. "How does it glow" and "why is it not on" ask something else.
  const now = !asked.has('how', 'why', 'not') && (asked.ends('on', 'off') || asked.words.some((t) => ['glow', 'glows', 'glowing', 'lit', 'jal'].includes(t.text)));
  const state = now && !wants.length;

  // "Is the power on".
  if (now && asked.has('power') && !asked.rest(['power', 'circuit', 'works']).length) {
    return answer('circuit', {
      title: 'The power',
      text: known.live ? `The power is on: the circuit runs, at ${show(known.live.time, 's')} of simulated time now.` : 'The power is off, so nothing in the circuit works now. Switch it on, on the Circuit screen.',
      sources: [POWER],
      actions: [toCircuit],
      related: ['How do I switch the power on?'],
    });
  }

  // "What voltage does the LED need" asks what the part is made for, not what is there now.
  const made = asked.said('need', 'needs', 'needed', 'require', 'requires', 'required', 'should', 'chahiye', 'lagega', 'lagegi', 'lagana', 'lagau', 'lagaye');

  // "How many resistors do I have": counted in the circuit, with every part the word fits. "How many boards" counts
  // the parts that are boards. "How many can I use" is no count of what is there.
  const kinds = subject ? subject.wide : asked.has('board') && all.length ? known.parts.filter((d) => d.category === 'board') : [];
  if (asked.said('howmany', 'kitne') && !made && !asked.said('can', 'could', 'must', 'may', 'might', 'will', 'would') && kinds.length && !labels.length && !wants.length && !asked.rest(['circuit', 'part', 'all', 'board'], about).length) {
    const types = new Set(kinds.map((d) => d.type));
    const those = all.filter((p) => types.has(p.type));
    const name = !subject ? 'board' : kinds.length === 1 ? nameToAsk(kinds[0]!) : subject.tokens.map((t) => (t.text.length > 3 && t.text.endsWith('s') ? t.text.slice(0, -1) : t.text)).join(' ');
    if (!all.length) return cannot('circuit', { title, text: `The circuit is empty, so it has ${counted(0, name)}. Put parts on it first, or open an example.`, actions: [toCircuit] });
    return answer('circuit', {
      title,
      text: `Your circuit has ${counted(those.length, name)}${those.length ? `: ${listWords(those.slice(0, 30).map((p) => p.label))}${those.length > 30 ? ' and more' : ''}` : ''}.`,
      values: those.slice(0, 30).map((p) => {
        const def = defOf(known, p);
        const props = def ? propText(def, p).text : '';
        return fact(`part-${p.label.toLowerCase()}`, p.label, `${def?.name ?? p.type}${props ? `: ${props}` : ''}`);
      }),
      sources: [CIRCUIT],
      actions: those.length ? showParts(those) : [toCircuit],
    });
  }

  // "Is the LED on": every part of that kind in the circuit.
  if (state && !labels.length && subject && !asked.rest(['works', 'circuit', 'part'], about).length) {
    const types = new Set(subject.wide.map((d) => d.type));
    const those = all.filter((p) => types.has(p.type));
    if (!those.length) return cannot('circuit', { title, text: all.length ? `There is no ${nameToAsk(subject.defs[0]!)} in your circuit. It has ${listWords(all.slice(0, 12).map((p) => p.label))}${all.length > 12 ? ' and more' : ''}.` : `The circuit is empty, so there is no ${nameToAsk(subject.defs[0]!)} in it.`, actions: [toCircuit] });
    return stateAnswer(known, those);
  }
  if (!labels.length && wants.length && all.length && !made) {
    // "The current through the LED": the only LED of the circuit is meant. With two of them, nothing is certain.
    if (!subject || asked.rest(allowed, (t) => subject.tokens.includes(t)).length) return null;
    const types = new Set(subject.defs.map((d) => d.type));
    const those = all.filter((p) => types.has(p.type));
    if (!those.length) return null;
    if (those.length > 1) return cannot('circuit', { title, text: `Your circuit has ${those.length} of these: ${listWords(those.slice(0, 8).map((p) => p.label))}. Ask about one by its name.`, actions: showParts(those), related: [`${WANTS[wants[0]!]![1]} ${those[0]!.label}`] });
    return measuredAnswer(known, those[0]!, wants);
  }
  if (labels.length !== 1) return null;
  const token = labels[0]!;
  const name = token.raw.toUpperCase();
  if (asked.rest(allowed, (t) => t === token).length) return null;
  const found = labelled(known, token.text);
  if (!found.length) {
    // D13 is also a pin of a board. "Pin D13", and "D13" with that board in the circuit, are answered as that.
    const boards = boardsWithPin(known, token);
    const there = boards.some((b) => b.part !== undefined && all.some((p) => p.type === b.part!.type));
    if (boards.length && !wants.length && !asked.has('connect') && (asked.has('pins') || there)) return null;
    return cannot('circuit', {
      title,
      text: noSuchPart(known, name),
      actions: [toCircuit],
      related: [...boards.slice(0, 2).map((b) => `Pin ${name} of the ${b.name}`), all.length ? `What is ${all[0]!.label}?` : 'How do I add a resistor?'],
    });
  }
  if (found.length > 1) return cannot('circuit', { title, text: `${found.length} parts are called ${name}. Give one of them another name in the details panel, then ask again.`, actions: showParts(found) });
  const part = found[0]!;
  const def = defOf(known, part);
  if (!def) return cannot('circuit', { title: part.label, text: `${part.label} is a part that this version of Anu does not know.`, actions: showParts([part]) });
  const actions = showParts([part]);

  if (state) return stateAnswer(known, [part]);

  // Its pins, and what each is joined to.
  if (asked.has('connect', 'pins')) {
    if (wants.length) return null;
    const net = known.netlist?.parts.find((p) => p.id === part.id);
    if (!net || !known.netlist) return cannot('circuit', { title: part.label, text: 'I do not have the connections of this circuit.', actions });
    const others = (pin: number): string[] =>
      known.netlist!.parts.flatMap((other) => {
        const otherDef = known.parts.find((d) => d.type === other.type);
        const label = known.circuit?.parts.get(other.id)?.label ?? other.id;
        return other.nets.flatMap((n, i) => (n === net.nets[pin] && !(other.id === part.id && i === pin) ? [`${label} ${otherDef?.pins[i]?.name ?? ''}`.trim()] : []));
      });
    const values = def.pins.map((pin, i) => fact(`pin-${pin.id}`, `Pin ${pin.name}`, listWords(others(i)) || 'joined to nothing'));
    return answer('circuit', {
      title: asked.has('connect') ? `${part.label}: what it is joined to` : `${part.label}: its pins`,
      text: values.map((v) => `${v.name} of ${part.label}: ${v.text}.`).join(' '),
      values,
      sources: [CIRCUIT],
      actions,
    });
  }

  // What it is, with its values.
  if (!wants.length) {
    const props = propText(def, part);
    const now = measured(known, part, def);
    const live: Value[] = now && def.pins.length === 2 && Number.isFinite(now.volts) && Number.isFinite(now.amps) ? [seen('volts-now', 'Voltage across it now', now.volts, 'V'), seen('amps-now', 'Current through it now', now.amps, 'A')] : [];
    return answer('circuit', {
      title: part.label,
      text: `${part.label} is ${article(def.name)} ${def.name}${props.text ? `: ${props.text}` : ''}. ${def.about}`,
      values: [...props.values, ...live],
      sources: [CIRCUIT, ...(live.length ? [liveSource(known)] : []), ...def.sources],
      actions,
      related: [`What is the current through ${part.label}?`, `What is ${part.label} connected to?`],
    });
  }

  return measuredAnswer(known, part, wants);
}

/** What the simulator measures on one part: its current, its voltage or its power. */
function measuredAnswer(known: Known, part: Part, wants: readonly string[]): Answer {
  const def = defOf(known, part);
  const actions = showParts([part]);
  if (!def) return cannot('circuit', { title: part.label, text: `${part.label} is a part that this version of Anu does not know.`, actions });
  if (!known.live) return cannot('circuit', { title: part.label, text: `Switch the power on first. Then Anu measures ${part.label}, and I can tell you.`, actions: [toCircuit] });
  const now = measured(known, part, def);
  if (!now) return cannot('circuit', { title: part.label, text: `The simulator has no values for ${part.label} yet. Wait a moment and ask again.`, actions });
  if (def.pins.length !== 2 && wants.some((w) => w !== 'power')) {
    const why = def.pins.length === 1 ? 'only one pin, so nothing is measured through it or across it' : `${def.pins.length} pins, so “through” and “across” could mean more than one thing`;
    return cannot('circuit', { title: part.label, text: `${part.label} has ${why}. Click it in the circuit: the details panel shows every pin.`, actions });
  }
  const values = wants.map((w) => {
    const [id, label, unit] = WANTS[w]!;
    return seen(id, `${label} ${part.label}`, id === 'watts' ? Math.abs(now.watts) : now[id], unit);
  });
  if (values.some((v) => !Number.isFinite(v.number))) return cannot('circuit', { title: part.label, text: `The simulator has no value for this on ${part.label}: nothing sets it.`, actions });
  return answer('circuit', {
    title: part.label,
    text: `${values.map((v) => `${v.name} is ${v.text}`).join(', and ')}${wants.includes('power') && now.watts < -1e-9 ? `. ${part.label} gives this power, it does not use it` : ''}. That is what the simulator measures now.`.replace(/^./, (c) => c.toUpperCase()),
    values,
    sources: [liveSource(known), CIRCUIT],
    actions,
  });
}

/** Whether parts are on now: the current through each, or that the power is off. A switch also says how it is set. */
function stateAnswer(known: Known, parts: readonly Part[]): Answer {
  const names = listWords(parts.slice(0, 6).map((p) => p.label));
  const title = parts.length === 1 ? parts[0]!.label : 'Your circuit';
  const actions = showParts(parts);
  const set = parts.slice(0, 6).flatMap((part) => {
    const def = defOf(known, part);
    return (def?.props ?? []).flatMap((prop) => (prop.kind === 'flag' ? [`${part.label}: “${prop.label}” is ${propOf(def!, part.props, prop.key) ? 'on' : 'off'}.`] : []));
  });
  if (!known.live) {
    return answer('circuit', { title, text: [`The power is off, so no current flows through ${names}.`, ...set, 'Switch the power on to see what happens.'].join(' '), sources: [POWER, CIRCUIT], actions: [...actions, toCircuit] });
  }
  const one = parts.length === 1;
  const values: Value[] = [];
  const lines: string[] = [];
  const unknown: string[] = [];
  for (const part of parts.slice(0, 6)) {
    const def = defOf(known, part);
    const now = def && def.pins.length === 2 ? measured(known, part, def) : null;
    if (!now || !Number.isFinite(now.amps)) {
      unknown.push(part.label);
      continue;
    }
    const key = one ? '' : `-${part.label.toLowerCase()}`;
    const amps = seen(`amps${key}`, `Current through ${part.label} now`, now.amps, 'A');
    values.push(amps, ...(Number.isFinite(now.volts) ? [seen(`volts${key}`, `Voltage across ${part.label} now`, now.volts, 'V')] : []));
    const warning = known.live.warnings.find((w) => w.parts.includes(part.id));
    lines.push(amps.number === 0 ? `No current flows through ${part.label} now, so it is off.${warning ? ` ${warning.text}` : ''}` : `Current flows through ${part.label} now: ${amps.text}${Number.isFinite(now.volts) ? `, with ${show(now.volts, 'V', 3)} across it` : ''}.`);
  }
  if (!lines.length) return cannot('circuit', { title, text: [...set, `I can tell this only for parts with two pins that the simulator has values for, and ${names} ${parts.length === 1 ? 'is' : 'are'} not. Click the part in the circuit: the details panel shows every pin.`].join(' '), actions });
  return answer('circuit', {
    title,
    text: [...set, ...lines, ...(unknown.length ? [`I cannot tell this for ${listWords(unknown)}.`] : []), 'That is what the simulator measures now.'].join(' '),
    values,
    sources: [liveSource(known), CIRCUIT, ...(lines.some((l) => l.startsWith('No current')) && known.live.warnings.length ? [CHECKS] : [])],
    actions,
  });
}

// ── What is wrong ──────────────────────────────────────────────────────

export function faultAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  const title = 'What is wrong with the circuit';
  const broken = asked.has('not') && asked.has('works');
  // A part can be named by its label (R2) or by what it is (the LED).
  const index = indexOf(known.parts);
  const subject = subjectOf(asked, index);
  const labels = labelsIn(asked);
  // "Is my circuit ok?" asks the same. So does "is R1 ok", when that is how the question ends.
  const OK = ['ok', 'okay', 'correct', 'alright', 'fine'];
  const fine = (asked.has('circuit') && asked.said(...OK)) || ((labels.length > 0 || subject !== null) && asked.ends(...OK));
  if (!asked.has('wrong') && !broken && !fine && !(asked.has('error') && asked.has('circuit'))) return null;
  if (asked.has('code', 'compiler', 'build', 'line', 'gcc')) return null;
  if (asked.rest(['wrong', 'not', 'works', 'why', 'circuit', 'error', 'part', 'how', 'project', 'connect'], (t) => labels.includes(t) || (subject?.tokens.includes(t) ?? false)).length) return null;
  const all = partsOf(known);
  // A part that is not there cannot be checked, whether the power is on or not.
  const named = labels.flatMap((t) => labelled(known, t.text));
  if (labels.length && !named.length) return cannot('fault', { title, text: noSuchPart(known, labels[0]!.raw.toUpperCase()), actions: [toCircuit] });
  if (!all.length) return cannot('fault', { title, text: 'The circuit is empty, so there is nothing to check. Put parts on it first, or open an example.', actions: [toCircuit], related: ['How do I open an example?'] });
  if (!known.live) return cannot('fault', { title, text: 'Switch the power on first. Anu checks the circuit while it runs, and then I can tell you what is wrong.', actions: [toCircuit], related: ['How do I switch the power on?'] });

  let about: Part[] | null = null;
  if (labels.length) about = named;
  else if (subject) {
    const types = new Set(subject.defs.map((d) => d.type));
    about = all.filter((p) => types.has(p.type));
    if (!about.length) return cannot('fault', { title, text: `There is no ${subject.defs[0]!.name} in your circuit.`, actions: [toCircuit] });
  }
  const ids = about ? new Set(about.map((p) => p.id)) : null;
  const warnings = known.live.warnings.filter((w) => !ids || w.parts.some((id) => ids.has(id)));
  const partsIn = (w: Warning): Part[] => w.parts.flatMap((id) => known.circuit?.parts.get(id) ?? []);
  if (!warnings.length) {
    const others = known.live.warnings.length;
    const readings = (about ?? []).slice(0, 4).flatMap((p): Value[] => {
      const def = defOf(known, p);
      const now = def && def.pins.length === 2 ? measured(known, p, def) : null;
      return now && Number.isFinite(now.amps) ? [seen(`amps-${p.label.toLowerCase()}`, `Current through ${p.label} now`, now.amps, 'A')] : [];
    });
    return answer('fault', {
      title,
      text: about
        ? `Anu found nothing wrong with ${listWords(about.slice(0, 6).map((p) => p.label))}.${others ? ` It has ${others === 1 ? 'one warning' : `${others} warnings`} about other parts: ask “what is wrong with my circuit”.` : ''}`
        : 'Anu found nothing wrong with this circuit. Its checks look for short circuits, parts the wrong way round, too much current or voltage, and pins joined to nothing.',
      values: readings,
      sources: [CHECKS, ...(readings.length ? [liveSource(known)] : [])],
      actions: about ? showParts(about) : [toCircuit],
    });
  }
  const order = ['danger', 'warn', 'info'];
  const sorted = [...warnings].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  const who = (w: Warning): string => listWords(partsIn(w).map((p) => p.label));
  return answer('fault', {
    title,
    text: `Anu found ${sorted.length === 1 ? 'one thing' : `${sorted.length} things`}. ${sorted.length > 1 ? 'The most serious: ' : ''}${who(sorted[0]!) ? `${who(sorted[0]!)}: ` : ''}${sorted[0]!.text}${sorted.length > 1 ? ' All of them are in the list below.' : ''}`,
    values: sorted.map((w) => fact(`warning-${w.code}`, `${LEVELS[w.level]}${who(w) ? `, ${who(w)}` : ''}`, w.text)),
    sources: [CHECKS],
    actions: sorted.flatMap((w) => showParts(partsIn(w))).slice(0, 4),
  });
}

// ── What the compiler says ─────────────────────────────────────────────

const where = (issue: BuildIssue): string => (issue.file === null ? 'Not in your own files' : issue.line > 0 ? `${issue.file}, line ${issue.line}` : issue.file);
const plainWords = (issue: BuildIssue): string => issue.hint ?? `Anu has no simple words for this one. The compiler says: ${issue.text.slice(0, LONGEST)}`;

export function codeAnswer(asked: Asked): Answer | null {
  const { known } = asked;
  const title = 'What the compiler says';
  const pasted = asked.has('gcc');
  // "How do I compile" asks how to use Anu, not what the compiler said.
  if (asked.has('how') && !pasted && !asked.has('not', 'wrong', 'why', 'error', 'mean')) return null;
  const aboutCode = asked.has('compiler') || pasted || (asked.has('error') && !asked.has('circuit')) || (asked.has('code', 'build') && asked.has('not', 'wrong', 'why', 'works'));
  if (!aboutCode) return null;
  const toCode: Action = { do: 'go', screen: 'code', label: 'Go to the code' };
  const issues = known.issues;
  const lineAt = asked.words.findIndex((t) => t.concept === 'line');
  const lineToken = lineAt < 0 ? undefined : asked.words[lineAt + 1];
  const line = lineToken?.quantity?.bare ? lineToken.quantity.value : undefined;
  // Words of a pasted message are the compiler's, not a question we have to understand.
  if (!pasted && asked.rest(['compiler', 'error', 'code', 'build', 'not', 'wrong', 'why', 'works', 'mean', 'line', 'project', 'how'], (t) => t === lineToken && line !== undefined).length) return null;
  if (issues === undefined || issues === null) return cannot('code', { title, text: 'Build the code first, on the Code screen. Then I can say in simple words what the compiler found.', actions: [toCode], related: ['How do I build my code?'] });
  if (!issues.length) return answer('code', { title, text: 'The last build found no problems.', sources: [COMPILER], actions: [toCode] });

  let chosen = [...issues];
  if (pasted) {
    // The message that was pasted: every word of the compiler's text is in the question.
    const typed = new Set(asked.all.map((t) => t.text));
    chosen = issues.filter((i) => {
      const words = wordsIn(i.text.slice(0, LONGEST)).filter((w) => w.length > 1);
      return words.length > 0 && words.every((w) => typed.has(w));
    });
    if (!chosen.length) return cannot('code', { title, text: 'This message is not among the problems of your last build. Build the code again, then ask “what does the compiler error mean”.', actions: [toCode] });
  } else if (line !== undefined) {
    chosen = issues.filter((i) => i.line === line);
    if (!chosen.length) return cannot('code', { title, text: `The last build found no problem on line ${line}. It found problems on ${listWords([...new Set(issues.filter((i) => i.line > 0).map((i) => `line ${i.line}`))].slice(0, 6))}.`, actions: [toCode] });
  }
  const errors = chosen.filter((i) => i.level === 'error');
  const shown = (errors.length ? [...errors, ...chosen.filter((i) => i.level !== 'error')] : chosen).slice(0, MOST_ISSUES);
  const count = chosen.length === 1 ? 'one problem' : `${chosen.length} problems`;
  return answer('code', {
    title,
    text: `${line !== undefined || pasted ? 'It is' : 'The last build found'} ${count}. ${shown.length === 1 ? '' : 'The first: '}${plainWords(shown[0]!)}${chosen.length > 1 ? ' Often fixing the first makes the others go away.' : ''}`,
    values: shown.map((i, n) => fact(`issue-${n + 1}`, `${i.level === 'error' ? 'Mistake' : 'Warning'}: ${where(i)}`, plainWords(i))),
    steps: shown.map((i) => `${where(i)}: the compiler says “${i.text.slice(0, LONGEST)}”`),
    sources: [COMPILER, ...(shown.some((i) => i.hint) ? [HINTS] : [])],
    actions: [toCode],
  });
}

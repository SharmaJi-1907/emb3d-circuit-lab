// Everything the Library can show, boards and parts alike, in one shape: the list, the data sheet and the pictures use it.
import type { BoardDef, BoardPin, Fact, PartDef, PinDef, PinKind, Source } from '@anu/contract';
import { propOf } from '@anu/contract';

export type PinRole = PinKind | 'input' | 'output' | 'both' | 'passive' | 'none';

/** A pin of a board or of a part. Every `BoardPin` is one too. */
export interface ItemPin {
  readonly id: string;
  readonly name: string;
  readonly kind: PinRole;
  readonly functions: readonly string[];
  /** Its number on the case, where the maker counts them. */
  readonly number?: number;
  /** For a board: the pin of its chip. */
  readonly chip?: string;
  readonly warning?: string;
  /** For a board only. Null: not known. */
  readonly volts?: number | null;
  readonly amps?: number | null;
}

export interface Item {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly words: readonly string[];
  readonly group: GroupId;
  readonly pins: readonly ItemPin[];
  readonly facts: readonly Fact[];
  readonly sources: readonly Source[];
  readonly page?: string;
  readonly board?: BoardDef;
  /** What is put into a circuit. A board that is only shown has none. */
  readonly def?: PartDef;
}

const GROUPS = {
  arduino: ['boards', 'Arduino'],
  pi: ['boards', 'Raspberry Pi'],
  esp: ['boards', 'ESP'],
  stm: ['boards', 'STM32'],
  boards: ['boards', 'Other boards'],
  logic: ['chips', 'Logic chips'],
  timers: ['chips', 'Timers'],
  amplifiers: ['chips', 'Amplifiers'],
  regulators: ['chips', 'Regulators'],
  chips: ['chips', 'Other chips'],
  sensors: ['sensors', 'Sensors'],
  displays: ['displays', 'Displays'],
  motors: ['motors', 'Motors and drivers'],
  basic: ['basic', 'Basic parts'],
  switches: ['basic', 'Switches and buttons'],
  outputs: ['basic', 'Lights and sound'],
  diodes: ['basic', 'Diodes'],
  transistors: ['basic', 'Transistors'],
  power: ['basic', 'Power'],
} as const;

export type GroupId = keyof typeof GROUPS;
export type SectionId = (typeof GROUPS)[GroupId][0];

export const SECTIONS: readonly { readonly id: SectionId; readonly name: string }[] = [
  { id: 'boards', name: 'Boards' },
  { id: 'chips', name: 'Chips' },
  { id: 'sensors', name: 'Sensors' },
  { id: 'displays', name: 'Displays' },
  { id: 'motors', name: 'Motors' },
  { id: 'basic', name: 'Basic' },
];
/** In the order of the list. */
export const GROUP_IDS = Object.keys(GROUPS) as readonly GroupId[];
export const groupName = (id: GroupId): string => GROUPS[id][1];
export const sectionOf = (id: GroupId): SectionId => GROUPS[id][0];

/** By the chip or by who makes the board's software, as its build name tells. */
function boardGroup(board: BoardDef): GroupId {
  // Before Arduino: the pack for the Pico is one of Arduino's.
  if (/rp2040|rp2350|rpi_?pico/i.test(board.build)) return 'pi';
  if (/^arduino:/i.test(board.build)) return 'arduino';
  if (/^esp(32|8266):/i.test(board.build)) return 'esp';
  if (/stm32/i.test(board.build)) return 'stm';
  return 'boards';
}

function partGroup(def: PartDef): GroupId {
  switch (def.category) {
    case 'logic':
      return 'logic';
    case 'chip': {
      const says = (what: RegExp): boolean => def.words.some((w) => what.test(w)) || what.test(def.name);
      if (says(/^timer$|\btimer\b/i)) return 'timers';
      if (says(/^(op-?amp|amplifier|comparator)$/i)) return 'amplifiers';
      if (says(/^regulator$|\bregulator\b/i)) return 'regulators';
      return says(/^(logic|gate|counter|shift register|flip-flop)$/i) ? 'logic' : 'chips';
    }
    case 'sensor':
      return 'sensors';
    case 'display':
      return 'displays';
    case 'motor':
      return 'motors';
    case 'switch':
      return 'switches';
    case 'output':
      return 'outputs';
    case 'diode':
      return 'diodes';
    case 'transistor':
      return 'transistors';
    case 'power':
      return 'power';
    case 'basic':
      return 'basic';
    case 'board':
      return 'boards';
  }
}

/** A case with two rows of legs: its pins are counted down one side and up the other. */
export const hasTwoRows = (def: PartDef): boolean => def.body?.mounts === 'gap' && def.body.legs.length >= 6;

/** The number of each pin of a case with two rows, from where its legs are: along the near row, and back along the far one. */
export function pinNumbers(def: PartDef): ReadonlyMap<string, number> {
  if (!def.body || !hasTwoRows(def)) return new Map();
  const [near, far] = [def.body.legs.filter((l) => l.row === 0).sort((a, b) => a.col - b.col), def.body.legs.filter((l) => l.row > 0).sort((a, b) => b.col - a.col)];
  return new Map([...near, ...far].map((leg, i) => [leg.pin, i + 1]));
}

/** `14: SER (data)` is a name with its number and a note. The table has a column for each. */
function partPin(pin: PinDef, numbers: ReadonlyMap<string, number>): ItemPin {
  const [, printed, name = pin.name, note] = /^(?:(\d+): )?(.+?)(?: \((.+)\))?$/.exec(pin.name) ?? [];
  const number = numbers.get(pin.id) ?? (printed === undefined ? undefined : Number(printed));
  const does = pin.about ?? (note === undefined ? undefined : `${note[0]?.toUpperCase()}${note.slice(1)}`);
  return { id: pin.id, name, kind: pin.role ?? 'passive', functions: does === undefined ? [] : [does], ...(number === undefined ? {} : { number }) };
}

const ofPart = (def: PartDef): Item => {
  const numbers = pinNumbers(def);
  const pins = def.pins.map((p) => partPin(p, numbers));
  return {
    id: def.type,
    name: def.name,
    about: def.about,
    words: def.words,
    group: partGroup(def),
    pins: numbers.size ? pins.sort((a, b) => (a.number ?? 99) - (b.number ?? 99)) : pins,
    facts: def.facts ?? [],
    sources: def.sources,
    ...(def.page === undefined ? {} : { page: def.page }),
    def,
  };
};

const ofBoard = (board: BoardDef, parts: readonly PartDef[]): Item => {
  const def = parts.find((p) => p.board === board.id);
  const chip = board.facts.find((f) => /^chip$/i.test(f.name))?.value ?? '';
  const pins: readonly BoardPin[] = board.pins;
  return {
    id: board.id,
    name: board.name,
    about: board.about,
    words: [...(def?.words ?? []), 'board', ...chip.split(/[\s,]+/)],
    group: boardGroup(board),
    pins,
    facts: board.facts,
    sources: board.sources,
    page: board.page,
    board,
    ...(def ? { def } : {}),
  };
};

/** Every board, and every part that has a body, in the order of the list. */
export function itemsOf(boards: readonly BoardDef[], parts: readonly PartDef[]): Item[] {
  const all = [...boards.map((b) => ofBoard(b, parts)), ...parts.filter((p) => p.body && !boards.some((b) => b.id === p.board)).map(ofPart)];
  return GROUP_IDS.flatMap((group) => all.filter((item) => item.group === group));
}

/** What people look for first, in this order. Each finds at most one fact. */
const KEY = [
  /^(supply|working voltage|operating voltage|voltage range)/i,
  /(logic level|voltage of the pins|voltage of a pin|output voltage|forward voltage|resistance)/i,
  /current/i,
  /^(clock|speed|frequency|highest frequency|bandwidth)/i,
  /^(program memory|range|resolution|accuracy|gain|power)/i,
];
const HOW_MANY = 4;

/** The few facts that stand at the top, each cut to its first sentence. */
export function keyFacts(facts: readonly Fact[]): { readonly name: string; readonly value: string }[] {
  const taken = new Set<Fact>();
  for (const what of KEY) {
    const found = facts.find((f) => !taken.has(f) && what.test(f.name));
    if (found) taken.add(found);
  }
  for (const f of facts) if (taken.size < 2 && f.group !== 'package') taken.add(f);
  return [...taken].slice(0, HOW_MANY).map((f) => ({ name: f.name, value: f.value.split(/\.\s/)[0] ?? f.value }));
}

/** What the small picture in the list is made of. A board that is only shown has no part, so one is made up for its picture. */
export function pictureOf({ id, name, about, board, def, sources }: Item): PartDef | null {
  if (def?.body || !board) return def ?? null;
  return { type: `board-${id}`, name, category: 'board', about, words: [], prefix: '', pins: [], props: [], symbol: [], board: board.id, trust: 'model-only', sources, body: { shape: 'board', mounts: 'beside', legs: [], size: board.size } };
}

/** The values a part has before anybody changes them: the 3D model shows it so. */
export const usualProps = (def: PartDef): Record<string, number | string | boolean> =>
  Object.fromEntries(def.props.flatMap((p) => {
    const value = propOf(def, {}, p.key);
    return value === undefined ? [] : [[p.key, value]];
  }));

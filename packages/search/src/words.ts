// The words Anu understands in a question, in English and in the Hindi-English that students in India type.
// A word that is not here, and is no part, pin or value, is never skipped: the question then gets "I don't have data on this".
import { read, type Token } from './text.ts';

/** Words that carry no meaning of their own in a short question. */
const FILLERS = new Set(
  `a an the is are was were be been am it its this that these those there here i me my mine we our your their his her
  of in on at to for from with by and or into onto between across through thru via over per than as if then so also just
  what whats which whose when do does did done have has had having can could may might will would shall should must
  please pls plz kindly tell give show find calculate calculation compute work out get know want wants need needs needed require
  required requires use used using uses take takes taken put about some any much many times goes go going flow flows flowing
  equal equals called name named exactly approximately roughly around hi hello hey sir madam maam bro bhai yaar thanks thank
  ok okay explain describe say kind type sort thing correct alright fine taking draws drawing consume consumes consuming operating
  kya hai hain ka ki ke ko se me mein par pe aur ya hoga hogi hota hoti hote karta karti karte kare karo karna kar karu karun
  karein batao bataiye bataye bata dijiye dena chahiye lagega lagegi lagana lagau lagaye lagta liye kitna kitni kitne kaun kon
  konsa kaunsa kaunse sa si wala wali raha rahi rahe ho hu hoon tha thi ek yeh ye woh wo iska iski uska mujhe mera meri mere
  apna apni kaam banaye banana banau banate banaun kab howmany ac dc mains off`.split(/\s+/),
);

/** What a word stands for. Several words for the same thing share one name. */
const CONCEPTS: Readonly<Record<string, string>> = {
  how: 'how kaise kese kaisey howto',
  where: 'where kaha kahan kidhar',
  why: 'why kyu kyun kyon kyo',
  current: 'current currents amperage amp amps ampere amperes',
  voltage: 'voltage voltages potential volt volts',
  resistance: 'resistance ohm ohms',
  power: 'power wattage watt watts dissipated dissipation dissipates',
  ohmslaw: 'ohmslaw',
  load: 'load lamp bulb heater device',
  resistor: 'resistor resistors resister resisters',
  capacitor: 'capacitor capacitors cap caps condenser capacitance',
  inductor: 'inductor inductors coil coils inductance',
  led: 'led leds',
  colour: 'red yellow green blue white orange brown black violet purple grey gray gold golden silver',
  supply: 'supply battery source cell',
  forward: 'forward vf',
  series: 'series',
  parallel: 'parallel',
  total: 'total combined equivalent effective net together',
  divider: 'divider',
  output: 'output outputs out vout',
  rc: 'rc timeconstant tau',
  time: 'time',
  cutoff: 'cutoff corner',
  filter: 'filter lowpass highpass',
  charge: 'charge charging charges charged discharge fill',
  frequency: 'frequency freq rate',
  period: 'period',
  pulse: 'pulse',
  duty: 'duty',
  t555: 'ne555 lm555',
  timer: 'timer',
  astable: 'astable blink blinking blinks blinker oscillator',
  monostable: 'monostable oneshot',
  opamp: 'opamp amplifier',
  gain: 'gain amplification',
  inverting: 'inverting',
  noninverting: 'noninverting',
  rf: 'rf feedback',
  rin: 'rin rg',
  formula: 'formula equation law rule',
  colourcode: 'colourcode band bands colour color colours colors stripes rings',
  value: 'value values',
  mean: 'mean means meaning matlab',
  pins: 'pin pins pinout leg legs terminal terminals',
  limit: 'max maximum limit limits rating ratings highest most absolute withstand handle carry',
  trust: 'accurate accuracy checked tested trust trusted verified reliable model',
  works: 'work works working glow glows glowing lit jal chal function',
  not: 'not nahi nahin isnt arent doesnt dont wont cant cannot shouldnt mustnt no never without',
  wrong: 'wrong problem problems mistake mistakes fault faults issue issues galat galti dikkat gadbad trouble fix bug bugs check',
  error: 'error errors',
  circuit: 'circuit ckt schematic',
  project: 'project',
  connect: 'connected connection connections joined attached wired connect join jodna jode joden',
  part: 'part parts component components',
  all: 'list all every available',
  board: 'board boards microcontroller microcontrollers mcu',
  pwm: 'pwm',
  i2c: 'i2c iic twi',
  spi: 'spi',
  interrupt: 'interrupt interrupts',
  analog: 'analog analogue adc',
  digital: 'digital',
  serial: 'serial uart',
  input: 'input inputs',
  only: 'only',
  care: 'care careful caution avoid safe unsafe danger dangerous damage damaged damages warning warnings',
  compiler: 'compiler compile compiles compiled compilation compiling',
  build: 'build builds building',
  code: 'code sketch program',
  line: 'line',
  gcc: 'expected declared scope token undefined reference redefinition stray unqualified lvalue operand',
  anu: 'anu',
  ai: 'ai chatbot bot gpt chatgpt llm',
  internet: 'internet online offline',
  you: 'you u tum aap',
  who: 'who',
  answer: 'answer answers help ask questions topics',
  write: 'write',
  count: 'two three four both',
};

/**
 * Words that are one thing together. An empty text drops them: "how much" asks nothing by itself. "How many" is kept
 * as a word that says nothing, so that a count can be told from a description.
 */
const PHRASES: readonly (readonly [words: string, as: string])[] = [
  ['ohms law', 'ohmslaw'], ['ohm law', 'ohmslaw'], ['ohm s law', 'ohmslaw'],
  ['voltage divider', 'divider'], ['potential divider', 'divider'], ['resistor divider', 'divider'],
  ['time constant', 'timeconstant'], ['cut off', 'cutoff'], ['low pass', 'lowpass'], ['high pass', 'highpass'],
  ['one shot', 'oneshot'], ['single shot', 'oneshot'], ['op amp', 'opamp'], ['operational amplifier', 'opamp'],
  ['non inverting', 'noninverting'], ['colour code', 'colourcode'], ['color code', 'colourcode'], ['colour coding', 'colourcode'],
  ['color coding', 'colourcode'], ['colour bands', 'colourcode'], ['color bands', 'colourcode'],
  ['pin diagram', 'pinout'], ['pin out', 'pinout'], ['pin configuration', 'pinout'],
  ['how much', ''], ['how many', 'howmany'], ['number of', 'howmany'], ['how long', ''], ['how big', ''], ['how fast', ''],
  ['artificial intelligence', 'ai'], ['light up', 'glow'], ['lights up', 'glows'],
  ['dark mode', 'theme'], ['light mode', 'theme'], ['dark theme', 'theme'], ['light theme', 'theme'],
  ['key board', 'keyboard'], ['short cuts', 'shortcuts'], ['signal generator', 'generator'], ['function generator', 'generator'],
  ['and gate', 'andgate'], ['or gate', 'orgate'], ['not gate', 'notgate'], ['forward voltage', 'forward'], ['voltage drop', 'voltage'],
];

const CONCEPT_OF = new Map<string, string>();
for (const [concept, words] of Object.entries(CONCEPTS)) for (const word of words.split(' ')) CONCEPT_OF.set(word, concept);

/** The letters of a word that is nothing else, the smallest size for mending a spelling mistake. */
const MEND_FROM = 5;

/** Whether two words differ by one letter typed wrong, left out, added, or two letters swapped. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const [left, right] = [a.slice(i, a.length - j), b.slice(i, b.length - j)];
  if (left.length <= 1 && right.length <= 1) return true;
  return left.length === 2 && right.length === 2 && left[0] === right[1] && left[1] === right[0];
}

const isWord = (text: string): boolean => /^\p{L}+$/u.test(text);

/**
 * Reads a question. `names` are the words of the data in use now (parts, boards, labels, commands). A misspelt word
 * is mended only when exactly one known word is one slip away and begins with the same letter. Words with digits in
 * them are part numbers and values, and are never mended: 2N3905 is not 2N3904.
 */
export function understand(question: string, names: ReadonlySet<string>): Token[] {
  const typed = read(question);
  // Phrases first: "op amp" is one thing.
  const tokens: Token[] = [];
  for (let i = 0; i < typed.length; i++) {
    const phrase = PHRASES.find(([words]) => {
      const parts = words.split(' ');
      return parts.every((p, k) => typed[i + k] !== undefined && !typed[i + k]!.quantity && typed[i + k]!.text === p);
    });
    if (!phrase) {
      tokens.push(typed[i]!);
      continue;
    }
    const count = phrase[0].split(' ').length;
    if (phrase[1]) tokens.push({ text: phrase[1], raw: typed.slice(i, i + count).map((t) => t.raw).join(' '), filler: false });
    i += count - 1;
  }
  for (const token of tokens) {
    if (token.quantity && !token.quantity.bare) continue;
    let concept = CONCEPT_OF.get(token.text);
    if (!concept && !names.has(token.text) && !FILLERS.has(token.text) && !token.quantity && isWord(token.text) && token.text.length >= MEND_FROM) {
      const found = new Set<string>();
      for (const word of CONCEPT_OF.keys()) if (word.length >= MEND_FROM - 1 && word[0] === token.text[0] && near(word, token.text)) found.add(word);
      for (const word of names) if (word.length >= MEND_FROM - 1 && word[0] === token.text[0] && isWord(word) && near(word, token.text)) found.add(word);
      // Plurals of the same word count as one.
      const meanings = new Set([...found].map((w) => CONCEPT_OF.get(w) ?? w.replace(/s$/, '')));
      if (meanings.size === 1) {
        token.text = [...found].sort((a, b) => a.length - b.length)[0]!;
        concept = CONCEPT_OF.get(token.text);
      }
    }
    if (concept) token.concept = concept;
    else if (FILLERS.has(token.text)) token.filler = true;
  }
  return tokens;
}

/** What a word stands for: "total" and "together" are one thing. Undefined for a word that is only itself. */
export const conceptOf = (word: string): string | undefined => CONCEPT_OF.get(word);

export const isFiller = (word: string): boolean => FILLERS.has(word);

/** The LED and resistor colours as the data names them. */
export const colourOf = (text: string): string => ({ purple: 'violet', gray: 'grey', golden: 'gold' })[text] ?? text;

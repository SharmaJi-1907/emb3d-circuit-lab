// The two AVR chips that run a program here, and what is different between them: where their registers are, which
// pins their timers and ports have, and how much memory. Of the ATmega328P avr8js has it all; the ATmega2560's is from
// its datasheet (Microchip DS40002211A) and the names of its interrupts from avr-libc (iomxx0_1.h).

import {
  eepromConfig,
  INT0,
  INT1,
  PCINT0,
  PCINT1,
  PCINT2,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
  watchdogConfig,
  type AVRIOPort,
  type AVRTimer,
  type AVRUSART,
} from 'avr8js';

type AVRPortConfig = ConstructorParameters<typeof AVRIOPort>[1];
type AVRTimerConfig = ConstructorParameters<typeof AVRTimer>[1];
type USARTConfig = ConstructorParameters<typeof AVRUSART>[1];

export type PortName = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'j' | 'k' | 'l';
export type PortBit = readonly [port: PortName, bit: number];

export interface AvrChip {
  readonly name: string;
  /** Bytes of each memory. */
  readonly flash: number;
  readonly eeprom: number;
  readonly sram: number;
  /** Where the memory begins, after the registers. */
  readonly ram: number;
  readonly ports: Partial<Record<PortName, AVRPortConfig>>;
  /** `capture` is the pin whose changes a timer can note the time of. */
  readonly timers: readonly { readonly config: AVRTimerConfig; readonly capture?: PortBit }[];
  /** The first is the one USB is on. */
  readonly uarts: readonly { readonly config: USARTConfig; readonly rx: PortBit; readonly tx: PortBit }[];
  readonly spi: { readonly config: typeof spiConfig; readonly ss: PortBit; readonly mosi: PortBit; readonly miso: PortBit; readonly sck: PortBit };
  readonly twi: { readonly config: typeof twiConfig; readonly sda: PortBit; readonly scl: PortBit };
  /** INT0 and up: which pin each is, and the two bits that say at which change. */
  readonly interrupts: readonly { readonly at: PortBit; readonly control: number; readonly shift: number; readonly address: number }[];
  /** The pins that interrupt it on any change, by group and then by bit of the group's register. */
  readonly changes: readonly { readonly mask: number; readonly pins: readonly (PortBit | null)[] }[];
  /** The two sides of the analog comparator. */
  readonly compares: readonly [plus: PortBit, minus: PortBit];
  /** The interrupts of the converter and the comparator; what a REFS of 2 and of 3 compare with, null for nothing it has. */
  readonly analog: { readonly done: number; readonly compared: number; readonly channels: 8 | 16; readonly references: readonly [number | null, number] };
  readonly watchdog: typeof watchdogConfig;
  readonly saves: typeof eepromConfig;
}

const bits = (port: PortName): PortBit[] => [0, 1, 2, 3, 4, 5, 6, 7].map((bit) => [port, bit]);

export const ATMEGA328P: AvrChip = {
  name: 'ATmega328P',
  flash: 32 * 1024,
  eeprom: 1024,
  sram: 2048,
  ram: 0x100,
  ports: { b: portBConfig, c: portCConfig, d: portDConfig },
  timers: [{ config: timer0Config }, { config: timer1Config, capture: ['b', 0] }, { config: timer2Config }],
  uarts: [{ config: usart0Config, rx: ['d', 0], tx: ['d', 1] }],
  spi: { config: spiConfig, ss: ['b', 2], mosi: ['b', 3], miso: ['b', 4], sck: ['b', 5] },
  twi: { config: twiConfig, sda: ['c', 4], scl: ['c', 5] },
  interrupts: [
    { at: ['d', 2], control: 0x69, shift: 0, address: 2 },
    { at: ['d', 3], control: 0x69, shift: 2, address: 4 },
  ],
  changes: [
    { mask: 0x6b, pins: bits('b') },
    { mask: 0x6c, pins: bits('c') },
    { mask: 0x6d, pins: bits('d') },
  ],
  compares: [
    ['d', 6],
    ['d', 7],
  ],
  analog: { done: 0x2a, compared: 0x2e, channels: 8, references: [null, 1.1] },
  watchdog: watchdogConfig,
  saves: eepromConfig,
};

/** An interrupt's place in the program from its number: two words each. */
const vector = (n: number): number => 2 * n;

const [EICRA, EICRB] = [0x69, 0x6a];
/** INT0 to INT3 are on port D with one register, INT4 to INT7 on port E with the other. */
const external = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({
  at: [n < 4 ? 'd' : 'e', n] as PortBit,
  control: n < 4 ? EICRA : EICRB,
  shift: 2 * (n % 4),
  address: vector(n + 1),
}));
const wakes = (from: number): AVRPortConfig['externalInterrupts'] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((n) =>
    n < from || n >= from + 4 ? null : { ...(n ? INT1 : INT0), EICR: external[n].control, index: n, iscOffset: external[n].shift, interrupt: external[n].address },
  );

/** Port B is the first group. Of the second, bit 0 is PE0 and the rest are PJ0 to PJ6; port K is the third. */
const change = {
  b: { ...PCINT0, pinChangeInterrupt: vector(9) },
  e: { ...PCINT1, pinChangeInterrupt: vector(10), mask: 0x01 },
  j: { ...PCINT1, pinChangeInterrupt: vector(10), mask: 0x7f, offset: 1 },
  k: { ...PCINT2, pinChangeInterrupt: vector(11) },
};

/** Timers 1, 3, 4 and 5 are the same but for where they are, with a third output each. */
const wide = (at: number, flags: number, enable: number, first: number, port: AVRPortConfig, pins: readonly [number, number, number], clock: readonly [AVRPortConfig, number]): AVRTimerConfig => ({
  ...timer1Config,
  TCCRA: at,
  TCCRB: at + 1,
  TCCRC: at + 2,
  TCNT: at + 4,
  ICR: at + 6,
  OCRA: at + 8,
  OCRB: at + 10,
  OCRC: at + 12,
  TIFR: flags,
  TIMSK: enable,
  captureInterrupt: vector(first),
  compAInterrupt: vector(first + 1),
  compBInterrupt: vector(first + 2),
  compCInterrupt: vector(first + 3),
  ovfInterrupt: vector(first + 4),
  compPortA: port.PORT,
  compPinA: pins[0],
  compPortB: port.PORT,
  compPinB: pins[1],
  compPortC: port.PORT,
  compPinC: pins[2],
  // The third output's bits in TIFR and TIMSK, which avr8js has nothing for.
  OCFC: 0x08,
  OCIEC: 0x08,
  externalClockPort: clock[0].PORT,
  externalClockPin: clock[1],
});

const serial = (at: number, first: number): USARTConfig => ({
  UCSRA: at,
  UCSRB: at + 1,
  UCSRC: at + 2,
  UBRRL: at + 4,
  UBRRH: at + 5,
  UDR: at + 6,
  rxCompleteInterrupt: vector(first),
  dataRegisterEmptyInterrupt: vector(first + 1),
  txCompleteInterrupt: vector(first + 2),
});

export const ATMEGA2560: AvrChip = {
  name: 'ATmega2560',
  flash: 256 * 1024,
  eeprom: 4096,
  sram: 8192,
  ram: 0x200,
  ports: {
    a: portAConfig,
    b: { ...portBConfig, pinChange: change.b },
    c: { ...portCConfig, pinChange: undefined },
    d: { ...portDConfig, pinChange: undefined, externalInterrupts: wakes(0) },
    e: { ...portEConfig, pinChange: change.e, externalInterrupts: wakes(4) },
    f: portFConfig,
    g: portGConfig,
    h: portHConfig,
    j: { ...portJConfig, pinChange: change.j },
    k: { ...portKConfig, pinChange: change.k },
    l: portLConfig,
  },
  timers: [
    {
      config: {
        ...timer0Config,
        compAInterrupt: vector(21),
        compBInterrupt: vector(22),
        ovfInterrupt: vector(23),
        compPortA: portBConfig.PORT,
        compPinA: 7,
        compPortB: portGConfig.PORT,
        compPinB: 5,
        externalClockPort: portDConfig.PORT,
        externalClockPin: 7,
      },
    },
    { config: wide(0x80, 0x36, 0x6f, 16, portBConfig, [5, 6, 7], [portDConfig, 6]), capture: ['d', 4] },
    {
      config: {
        ...timer2Config,
        compAInterrupt: vector(13),
        compBInterrupt: vector(14),
        ovfInterrupt: vector(15),
        compPortA: portBConfig.PORT,
        compPinA: 4,
        compPortB: portHConfig.PORT,
        compPinB: 6,
      },
    },
    { config: wide(0x90, 0x38, 0x71, 31, portEConfig, [3, 4, 5], [portEConfig, 6]), capture: ['e', 7] },
    { config: wide(0xa0, 0x39, 0x72, 41, portHConfig, [3, 4, 5], [portHConfig, 7]), capture: ['l', 0] },
    { config: wide(0x120, 0x3a, 0x73, 46, portLConfig, [3, 4, 5], [portLConfig, 2]), capture: ['l', 1] },
  ],
  uarts: [
    { config: serial(0xc0, 25), rx: ['e', 0], tx: ['e', 1] },
    { config: serial(0xc8, 36), rx: ['d', 2], tx: ['d', 3] },
    { config: serial(0xd0, 51), rx: ['h', 0], tx: ['h', 1] },
    { config: serial(0x130, 54), rx: ['j', 0], tx: ['j', 1] },
  ],
  spi: { config: { ...spiConfig, spiInterrupt: vector(24) }, ss: ['b', 0], sck: ['b', 1], mosi: ['b', 2], miso: ['b', 3] },
  twi: { config: { ...twiConfig, twiInterrupt: vector(39) }, scl: ['d', 0], sda: ['d', 1] },
  interrupts: external,
  changes: [
    { mask: 0x6b, pins: bits('b') },
    { mask: 0x6c, pins: [['e', 0], ...bits('j').slice(0, 7)] },
    { mask: 0x6d, pins: bits('k') },
  ],
  compares: [
    ['e', 2],
    ['e', 3],
  ],
  analog: { done: vector(29), compared: vector(28), channels: 16, references: [1.1, 2.56] },
  watchdog: { ...watchdogConfig, watchdogInterrupt: vector(12) },
  saves: { ...eepromConfig, eepromReadyInterrupt: vector(30) },
};

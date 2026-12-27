// The Raspberry Pi Pico family, seen from above with the USB socket at the top. Lengths are millimetres.
// The four boards share their size, their 40 pins and most of their words, so they are made together from what is different.
// Places are from the drawings with sizes in Raspberry Pi's datasheets.
import type { BoardDef, Fact, Solid, Source } from '@anu/contract';
import { gp } from '../chips/rp2.ts';
import { ground, line, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [21, 51, 1];
const [LEFT, RIGHT, FIRST] = [1.61, 19.39, 1.37];

const RP2040: Source = {
  for: 'what every pin of the chip can do; 3.6 V at most on a pin (0.3 V above its supply), 2 to 12 mA for one pin, 50 mA for all pins together; processor and memory',
  title: 'Raspberry Pi, RP2040 datasheet (tables 2 and 646)',
  url: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf',
};
const RP2350: Source = {
  for: 'what every pin of the chip can do; pins that stand 5.5 V while the chip has power, analog pins that do not; 2 to 12 mA for one pin, 100 mA for all pins together; processor and memory',
  title: 'Raspberry Pi, RP2350 datasheet (sections 1, 14.8 and 14.9)',
  url: 'https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf',
};
const CORE: Source = {
  for: 'the name of the board for building; the usual pins of Serial1, Wire and SPI in Arduino code; the light',
  title: 'arduino-pico (Earle F. Philhower), boards.txt and variants',
  url: 'https://github.com/earlephilhower/arduino-pico/blob/master/boards.txt',
};
const MBED: Source = {
  for: CORE.for,
  title: 'ArduinoCore-mbed, boards.txt and variants/RASPBERRY_PI_PICO/pins_arduino.h',
  url: 'https://github.com/arduino/ArduinoCore-mbed/blob/main/boards.txt',
};
const KICAD: Source = {
  for: 'second check of the size and of the places of the 40 pins, and where the light is',
  title: 'KiCad footprint library, Module.pretty/RaspberryPi_Pico_Common_THT.kicad_mod',
  url: 'https://gitlab.com/kicad/libraries/kicad-footprints/-/blob/master/Module.pretty/RaspberryPi_Pico_Common_THT.kicad_mod',
};

const CHIPS = {
  RP2040: {
    source: RP2040,
    volts: 3.6,
    cores: '2 cores (Arm Cortex-M0+), up to 133 MHz',
    memory: '264 KB SRAM',
    flash: '2 MB flash',
    all: '50 mA at most',
    voltage: '3.3 V. They do not stand 5 V: 3.6 V is the most',
    warning: 'The pins work at 3.3 V. More than 3.6 V on a pin can damage the chip, so never connect 5 V to one.',
  },
  RP2350: {
    source: RP2350,
    volts: 5.5,
    cores: '2 cores (Arm Cortex-M33 or RISC-V Hazard3, you choose), up to 150 MHz',
    memory: '520 KB SRAM',
    flash: '4 MB flash',
    all: '100 mA at most',
    voltage: '3.3 V. GP0 to GP22 stand up to 5.5 V, but only while the board has power. GP26 to GP28 do not: 3.6 V is the most',
    warning: 'The pins give 3.3 V. GP0 to GP22 stand 5 V only while the board has power, and GP26 to GP28 never do: keep all of them at 3.3 V to be safe.',
  },
} as const;

interface Version {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly build: string;
  readonly virtual: BoardDef['virtual'];
  readonly chip: keyof typeof CHIPS;
  readonly radio: boolean;
  readonly sheet: Source;
  /** The parts whose places are not the same on all four. */
  readonly parts: readonly Solid[];
  /** Where the middle one of the three debug pins is. */
  readonly debug: readonly [x: number, y: number];
}

const ADC_WARNING = 'Never more than 3.3 V here: an analog pin has a diode to the 3.3 V supply.';

function make(v: Version): { readonly board: BoardDef; readonly notes: BoardNotes } {
  const chip = CHIPS[v.chip];
  const io = (n: number, ...first: string[]): PinFacts => gp(n, n >= 26 ? { volts: 3.6, first, warning: ADC_WARNING } : { volts: chip.volts, first });
  const left = line(LEFT, FIRST, 'down', [
    io(0, 'TX of Serial1 in Arduino code'),
    io(1, 'RX of Serial1 in Arduino code'),
    ground(1),
    io(2),
    io(3),
    io(4, 'the usual I2C SDA'),
    io(5, 'the usual I2C SCL'),
    ground(2),
    ...[6, 7, 8, 9].map((n) => io(n)),
    ground(3),
    ...[10, 11, 12, 13].map((n) => io(n)),
    ground(4),
    io(14),
    io(15),
  ]);
  const right = line(RIGHT, FIRST, 'down', [
    { id: 'vbus', name: 'VBUS', kind: 'power', functions: ['the 5 V of USB, out'], volts: 5.5, amps: null, warning: 'Has 5 V only while USB is connected. Never lead it to a GPIO pin.' },
    { id: 'vsys', name: 'VSYS', kind: 'power', functions: ['1.8 to 5.5 V in, from a battery'], volts: 5.5, amps: null, warning: 'Takes 1.8 to 5.5 V. With USB connected as well, put a Schottky diode between your supply and this pin.' },
    ground(7),
    { id: '3v3en', name: '3V3_EN', kind: 'control', functions: ['low switches the 3.3 V supply off, and the chip with it'], volts: 5.5, amps: null, warning: 'Pulled up to VSYS on the board. Leave it free, or join it to GND to switch the board off.' },
    { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'Gives 3.3 V: take less than 300 mA. Never connect 5 V here.' },
    { id: 'adcvref', name: 'ADC_VREF', kind: 'other', functions: ['analog reference'], volts: 3.6, amps: null, warning: 'Gets 3.3 V through a filter on the board. Leave it free unless you have a better reference.' },
    io(28),
    { id: 'agnd', name: 'AGND', kind: 'ground', functions: ['ground for the analog inputs'], volts: 0, amps: null },
    io(27),
    io(26),
    { id: 'run', name: 'RUN', kind: 'control', functions: ['reset: low starts the program again'], chip: 'RUN', volts: 3.6, amps: null, warning: 'Pulled up to 3.3 V. Never give it 5 V.' },
    io(22),
    ground(6),
    io(21),
    io(20),
    io(19, 'the usual SPI MOSI'),
    io(18, 'the usual SPI SCK'),
    ground(5),
    io(17, 'the usual SPI SS'),
    io(16, 'the usual SPI MISO'),
  ]);
  const [dx, dy] = v.debug;
  const debug = line(dx - 2.54, dy, 'right', [
    { id: 'swclk', name: 'SWCLK', kind: 'other', functions: ['clock of the debug port'], chip: 'SWCLK', volts: 3.6, amps: null },
    { ...ground(8), functions: ['ground of the debug port'] },
    { id: 'swdio', name: 'SWDIO', kind: 'other', functions: ['data of the debug port'], chip: 'SWDIO', volts: 3.6, amps: null },
  ]);
  const facts: Fact[] = [
    { name: 'Chip', value: v.chip === 'RP2040' ? 'RP2040' : 'RP2350A', source: 0 },
    { name: 'Processor', value: chip.cores, source: 0 },
    { name: 'Program memory', value: chip.flash, source: 0 },
    { name: 'Working memory', value: chip.memory, source: 0 },
    ...(v.radio ? [{ name: 'Radio', value: 'Wi-Fi 802.11n at 2.4 GHz and Bluetooth 5.2, from an Infineon CYW43439', source: 0 }] : []),
    { name: 'Voltage of the pins', value: chip.voltage, group: 'limits', source: 1 },
    { name: 'Current of one pin', value: '4 mA as set at the start, up to 12 mA at the strongest setting', group: 'electrical', source: 1 },
    { name: 'Current of all pins together', value: chip.all, group: 'limits', source: 1 },
    { name: '3.3 V pin', value: 'less than 300 mA', group: 'limits', source: 0 },
    { name: 'Supply', value: 'USB, or 1.8 to 5.5 V at VSYS', group: 'electrical', source: 0 },
    { name: 'Header pins', value: '40: 26 GPIO, 8 ground, and 6 for the supply and control. 3 more are for debugging', source: 0 },
    { name: 'Analog inputs', value: '3: GP26, GP27 and GP28, of 12 bits', source: 0 },
    { name: 'PWM', value: 'on every GPIO. Two pins with the same PWM name (GP0 and GP16) always do the same', source: 1 },
    { name: 'Serial', value: 'Serial is the USB. Serial1 is GP0 (TX) and GP1 (RX)', source: 2 },
    { name: 'I2C', value: 'GP4 (SDA) and GP5 (SCL), and other pins if you choose them', source: 0 },
    { name: 'SPI', value: 'GP16 (MISO), GP17 (SS), GP18 (SCK) and GP19 (MOSI), and other pins if you choose them', source: 0 },
    { name: 'Light on the board', value: v.radio ? 'worked by the radio chip and not by a GPIO: use LED_BUILTIN in your code' : 'on GPIO25, which is not on a header pin: use LED_BUILTIN in your code', source: 0 },
    { name: 'Button', value: 'BOOTSEL: hold it while you connect USB, and the board shows up as a disk for programs', source: 0 },
    { name: 'USB', value: 'Micro-B socket, straight to the chip', source: 0 },
    { name: 'Size', value: '51 x 21 mm, 1 mm thick', group: 'package', source: 0 },
    { name: 'Holes', value: '4 holes of 2.1 mm', group: 'package', source: 0 },
    { name: 'Pin rows', value: '2 rows of 20 pins, 2.54 mm apart, the rows 17.78 mm apart', group: 'package', source: 0 },
  ];
  return {
    board: {
      id: v.id,
      name: v.name,
      about: v.about,
      build: v.build,
      virtual: v.virtual,
      size: [WIDE, LONG, THICK],
      holes: [
        { x: 4.8, y: 2, d: 2.1 },
        { x: 16.2, y: 2, d: 2.1 },
        { x: 4.8, y: 49, d: 2.1 },
        { x: 16.2, y: 49, d: 2.1 },
      ],
      pins: [...left, ...right, ...debug],
      solids: [
        { at: [10.5, 1.55], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 5.7] },
        { at: [7.05, 11.85], height: 1.9, material: 'plastic', name: 'BOOTSEL button: hold it while you connect USB to load a program', box: [3.5, 4.4] },
        { at: [4.8, 4.8], height: 0.6, material: 'white', name: v.radio ? 'The light of LED_BUILTIN, worked by the radio chip' : 'The light of LED_BUILTIN, on GPIO25', box: [1.6, 0.8] },
        { at: [16.4, 6.3], height: 1.1, material: 'chip', name: 'Diode between USB and VSYS', box: [1.8, 2.7] },
        { at: [16.4, 10.8], height: 1.2, material: 'chip', name: 'Coil of the 3.3 V supply', box: [2, 2.5] },
        ...v.parts,
        strip('Pin strip: GP0 to GP15', THICK, left),
        strip('Pin strip: VBUS to GP16', THICK, right),
      ],
      facts,
      warnings: [
        chip.warning,
        `All pins together: ${chip.all}. Give a motor, a relay or many lights their own supply and a transistor.`,
        'The analog pins GP26, GP27 and GP28 take 0 to 3.3 V only.',
        'VSYS takes 1.8 to 5.5 V. A 9 V battery there can destroy the board.',
        v.radio ? 'Keep metal away from the end without USB: the Wi-Fi antenna is there.' : 'GPIO23, 24, 25 and 29 are used on the board itself and are not on a header pin.',
      ],
      page: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html',
      sources: [v.sheet, chip.source, v.id === 'pico' ? MBED : CORE, KICAD],
    },
    notes: {
      colour: 'green',
      estimated: [
        'The places of the chips, the button and the small parts are read from the drawing in the datasheet, to about 0.2 mm. The drawing gives no numbers for them.',
        'The heights of the parts are usual sizes for such parts, not measured.',
        'The board comes with or without pin strips. It is drawn with them, as it is used in a breadboard. The three debug pins are drawn without.',
        'The light has no pin of its own on the headers, so the model never lights it.',
      ],
      usualAmps: 'The strongest setting of a pin, not a hard limit: Raspberry Pi gives a limit for all pins together only.',
    },
  };
}

const PIN_WORDS = 'the name, order and place of all pins; the size, the holes and the drawing with sizes; what each supply pin takes and gives; the parts on the board';

const V1 = make({
  id: 'pico',
  name: 'Raspberry Pi Pico',
  about: 'A small, cheap board with the RP2040 chip: 26 pins that work at 3.3 V, 3 analog inputs, and PWM on every pin.',
  build: 'arduino:mbed_rp2040:pico',
  virtual: 'program',
  chip: 'RP2040',
  radio: false,
  sheet: { for: PIN_WORDS, title: 'Raspberry Pi, Pico datasheet', url: 'https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf' },
  debug: [10.5, 49.4],
  parts: [
    { at: [10.5, 25.8], height: 0.9, material: 'chip', name: 'RP2040, the chip that runs the program', text: 'RP2040', box: [7, 7] },
    { at: [8.25, 34.4], height: 0.6, material: 'chip', name: 'Flash memory, 2 MB', box: [3, 2] },
    { at: [6.65, 18.9], height: 0.7, material: 'metal', name: '12 MHz crystal, the clock of the chip', box: [2.5, 3.2] },
    { at: [13.3, 10.8], height: 0.8, material: 'chip', name: '3.3 V supply (RT6150)', box: [2.5, 2.5] },
  ],
});

const radioParts = (chip: string, flash: string): Solid[] => [
  { at: [10.5, 23.9], height: 0.9, material: 'chip', name: `${chip}, the chip that runs the program`, text: chip, box: [7, 7] },
  { at: [5.7, 30.3], height: 0.6, material: 'chip', name: `Flash memory, ${flash}`, box: [3, 2] },
  { at: [7.1, 16.8], height: 0.7, material: 'metal', name: '12 MHz crystal, the clock of the chip', box: [3.2, 2.5] },
  { at: [12.7, 10.85], height: 0.8, material: 'chip', name: '3.3 V supply (RT6154)', box: [4, 3] },
  { at: [10.5, 37.9], height: 1.6, material: 'metal', name: 'Metal cover of the radio. The Wi-Fi and Bluetooth chip is under it', box: [12.2, 10.4] },
];
const RADIO_DEBUG = [13.624, 31.2] as const;

const V1W = make({
  id: 'picow',
  name: 'Raspberry Pi Pico W',
  about: 'The Raspberry Pi Pico with Wi-Fi and Bluetooth. The pins are the same as on the Pico.',
  build: 'rp2040:rp2040:rpipicow',
  virtual: 'information',
  chip: 'RP2040',
  radio: true,
  sheet: { for: PIN_WORDS, title: 'Raspberry Pi, Pico W datasheet', url: 'https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf' },
  debug: RADIO_DEBUG,
  parts: radioParts('RP2040', '2 MB'),
});

const V2 = make({
  id: 'pico2',
  name: 'Raspberry Pi Pico 2',
  about: 'The faster second Pico, with the RP2350 chip and twice the memory. The pins are the same as on the Pico.',
  build: 'rp2040:rp2040:rpipico2',
  virtual: 'information',
  chip: 'RP2350',
  radio: false,
  sheet: { for: PIN_WORDS, title: 'Raspberry Pi, Pico 2 datasheet', url: 'https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf' },
  debug: [10.5, 49.4],
  parts: [
    { at: [10.5, 25.9], height: 0.9, material: 'chip', name: 'RP2350A, the chip that runs the program', text: 'RP2350', box: [7, 7] },
    { at: [7.6, 32.9], height: 0.6, material: 'chip', name: 'Flash memory, 4 MB', box: [3, 2] },
    { at: [6.2, 19.2], height: 0.7, material: 'metal', name: '12 MHz crystal, the clock of the chip', box: [2.5, 3.2] },
    { at: [13.4, 10.7], height: 0.8, material: 'chip', name: '3.3 V supply (RT6150)', box: [2.5, 2.5] },
  ],
});

const V2W = make({
  id: 'pico2w',
  name: 'Raspberry Pi Pico 2 W',
  about: 'The Pico 2 with Wi-Fi and Bluetooth. The pins are the same as on the Pico.',
  build: 'rp2040:rp2040:rpipico2w',
  virtual: 'information',
  chip: 'RP2350',
  radio: true,
  sheet: { for: PIN_WORDS, title: 'Raspberry Pi, Pico 2 W datasheet', url: 'https://datasheets.raspberrypi.com/picow/pico-2-w-datasheet.pdf' },
  debug: RADIO_DEBUG,
  parts: radioParts('RP2350', '4 MB'),
});

export const PICOS = [V1, V1W, V2, V2W] as const;

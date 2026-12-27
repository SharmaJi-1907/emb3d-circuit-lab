// Sensors, and other things that tell a program something. What is round them is set by hand: props that the slider
// and the panel change while the circuit runs.
import type { PartDef } from '@anu/contract';
import { inRow, to92 } from './body.ts';
import { facts } from './facts.ts';
import { around, ENGINE, ground, moduleBox, READ_THE_LETTERS, type ModulePin } from './module-box.ts';

const vcc = (volts: string): ModulePin => ['vcc', 'VCC', `VCC (${volts})`, 'power', `The supply: ${volts}.`];
const SDA: ModulePin = ['sda', 'SDA', 'SDA (I2C data)', 'both', 'Joins the SDA pin of the board (A4 on an Uno or a Nano).'];
const SCL: ModulePin = ['scl', 'SCL', 'SCL (I2C clock)', 'input', 'Joins the SCL pin of the board (A5 on an Uno or a Nano).'];

const temperature = (min: number, max: number) => around('temperature', 'Temperature', '°C', 22, min, max);

const HCSR04 = 'https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf';
const DHT22 = 'https://cdn-shop.adafruit.com/datasheets/Digital+humidity+and+temperature+sensor+AM2302.pdf';
const DHT11 = 'https://cdn-shop.adafruit.com/datasheets/DHT11-chinese.pdf';
const GL5528 = 'https://cdn.sparkfun.com/datasheets/Sensors/LightImaging/SEN-09088.pdf';
const NTC = 'https://cdn-shop.adafruit.com/datasheets/103_3950_lookuptable.pdf';
const TMP36 = 'https://cdn.sparkfun.com/datasheets/Sensors/Temp/TMP35_36_37.pdf';
const PIR = 'https://cdn-learn.adafruit.com/downloads/pdf/pir-passive-infrared-proximity-motion-sensor.pdf';
const DS18B20 = 'https://cdn.sparkfun.com/datasheets/Sensors/Temp/DS18B20.pdf';
const DS3231 = 'https://learn.adafruit.com/adafruit-ds3231-precision-rtc-breakout/pinouts';
const BME280 = 'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf';
const MPU6050 = 'https://cdn.sparkfun.com/datasheets/Components/General%20IC/PS-MPU-6000A.pdf';
const KEYPAD = 'https://cdn.sparkfun.com/assets/f/f/a/5/0/DS-16038.pdf';
const KY023 = 'https://sensorkit.joy-it.net/en/sensors/ky-023';
const VS1838 = 'https://www.elecrow.com/download/Infrared%20receiver%20vs1838b.pdf';

/** The sensor itself, with four legs. `ohms`: the pull-up in its datasheet. */
const dhtPins = (ohms: string): readonly ModulePin[] => [
  vcc('3.3 to 5 V'),
  ['data', 'OUT', 'OUT (data)', 'both', `One wire for the question and the answer. Joins any digital pin. A real sensor also needs a resistor of ${ohms} from here to VCC.`],
  ['gnd', 'GND', 'GND', 'ground', 'The last of its four legs, 0 V. The third leg, before it, is not used.'],
];

const twoPins: PartDef['pins'] = [
  { id: '1', name: '1', x: -2, y: 0, role: 'passive', about: 'One end. It does not matter which way round it is.' },
  { id: '2', name: '2', x: 2, y: 0, role: 'passive', about: 'The other end.' },
];
const RESISTOR: PartDef['symbol'] = [{ line: [-2, 0, -1, 0] }, { line: [-1, -0.4, 1, -0.4, 1, 0.4, -1, 0.4], closed: true }, { line: [1, 0, 2, 0] }];

const KEYS = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'];
const REMOTE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#', 'up', 'left', 'OK', 'right', 'down'];
/** A button that stays held down until another one is chosen: for the keyboard, or where there is no picture to press on. */
const held = (keys: readonly string[]): PartDef['props'][number] => ({
  kind: 'choice',
  key: 'held',
  label: 'Hold a button down',
  default: 'none',
  live: true,
  options: [{ value: 'none', label: 'None' }, ...keys.map((key) => ({ value: key, label: key }))],
});

export const sensors: readonly PartDef[] = [
  {
    type: 'hc-sr04',
    name: 'HC-SR04 distance sensor',
    category: 'sensor',
    about: 'Measures how far away something is, from 2 cm to 4 m, by the echo of a sound too high to hear.',
    words: ['ultrasonic', 'distance', 'sonar', 'hcsr04', 'range', 'echo', 'parking', 'sensor'],
    prefix: 'US',
    ...moduleBox(
      [
        vcc('5 V'),
        ['trig', 'TRIG', 'TRIG (start)', 'input', 'High for 10 µs or longer starts one measurement.'],
        ['echo', 'ECHO', 'ECHO (answer)', 'output', 'High for 58 µs for each centimetre. It gives 5 V: too much for a 3.3 V board without a voltage divider.'],
        ground(),
      ],
      'HC-SR04',
      { half: 4, art: [{ circle: [0.4, 0.4, 0.8] }, { circle: [2.5, 0.4, 0.8] }] },
    ),
    props: [around('distance', 'Distance', 'cm', 30, 2, 450)],
    shows: 'distance',
    control: 'slide',
    controls: 'distance',
    trust: 'checked',
    sources: [
      { for: 'pins, 5 V, 15 mA, 10 µs trigger, 58 µs a centimetre, 2 to 400 cm, size', title: 'HC-SR04 user guide (ElecFreaks)', url: HCSR04 },
      { for: 'model only: it waits 0.45 ms before ECHO goes high, and with no echo ECHO stays high for 38 ms', title: ENGINE },
    ],
    body: { shape: 'ultrasonic', mounts: 'board', legs: inRow(['vcc', 'trig', 'echo', 'gnd']), size: [45, 15, 20], marking: 'HC-SR04' },
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '5 V', Current: '15 mA', 'Distance it measures': '2 cm to 4 m', 'Angle it sees': '15°' }),
      ...facts(0, 'timing', { 'Trigger pulse': '10 µs', 'Echo pulse': '58 µs for each centimetre', 'Time between two measurements': '60 ms or more' }),
    ],
    page: HCSR04,
  },
  ...([
    ['dht22', 'DHT22', 'Measures the temperature and how damp the air is, to a tenth. One reading every 2 seconds.', DHT22, temperature(-40, 80), [0, 100], [15.1, 7.7, 20]],
    ['dht11', 'DHT11', 'Measures the temperature and how damp the air is, in whole numbers. The cheap one of the two DHT sensors.', DHT11, temperature(0, 50), [20, 90], [12, 5.5, 15.5]],
  ] as const).map(
    ([type, name, about, url, warm, [dry, damp], size]): PartDef => ({
      type,
      name: `${name} humidity sensor`,
      category: 'sensor',
      about,
      words: ['humidity', 'temperature', 'dht', 'weather', 'air', 'damp', 'am2302', 'thermometer', 'sensor'],
      prefix: 'TH',
      ...moduleBox(dhtPins(type === 'dht22' ? '1 kΩ' : '5 kΩ'), name),
      props: [warm, around('humidity', 'Humidity', '%', 45, dry, damp)],
      shows: 'temperature',
      control: 'slide',
      controls: 'temperature',
      trust: 'model-only',
      sources: [
        { for: 'pins, pull-up, size, supply, what it measures and how exactly, the signal on its wire', title: type === 'dht22' ? 'AM2302/DHT22 datasheet (Aosong)' : 'DHT11 datasheet (Aosong, in Chinese)', url },
        { for: 'model only: a pull-up of 10 kΩ is inside, so it also works without the resistor. It answers with what it measured the last time it was asked', title: ENGINE },
      ],
      // The third leg goes nowhere in a DHT11; a DHT22 has a second GND there, and its datasheet joins only the fourth.
      body: { shape: 'dht', mounts: 'board', legs: [{ pin: 'vcc', col: 0, row: 0 }, { pin: 'data', col: 1, row: 0 }, { pin: 'gnd', col: 3, row: 0 }], size, marking: name },
      facts:
        type === 'dht22'
          ? [
              ...facts(0, 'electrical', { 'Supply voltage': '3.3 to 5.5 V', Current: '1 to 1.5 mA while it measures', Temperature: '−40 to 80 °C, ±0.5 °C', Humidity: '0 to 100 %, ±2 %' }),
              ...facts(0, 'timing', { 'Time between two readings': '2 s or more', 'Start signal': 'low for 1 to 10 ms' }),
            ]
          : [
              ...facts(0, 'electrical', { 'Supply voltage': '3 to 5.5 V', Temperature: '0 to 50 °C, ±2 °C', Humidity: '20 to 90 %, ±5 %' }),
              ...facts(0, 'timing', { 'Start signal': 'low for 18 ms or more', 'Wait after power on': '1 s' }),
            ],
      page: url,
    }),
  ),
  {
    type: 'photoresistor',
    name: 'Photoresistor (LDR)',
    category: 'sensor',
    about: 'A resistor that falls as the light on it grows: about 10 kΩ in dim light, 1 MΩ in the dark.',
    words: ['ldr', 'light', 'photocell', 'gl5528', 'dark', 'brightness', 'lux', 'sensor'],
    prefix: 'LDR',
    pins: twoPins,
    props: [around('light', 'Light', 'lux', 200, 0.1, 20_000)],
    shows: 'light',
    symbol: [...RESISTOR, { line: [-1, -1.6, -0.35, -0.75] }, { line: [-0.7, -0.85, -0.35, -0.75, -0.35, -1.1] }, { line: [-0.1, -1.6, 0.55, -0.75] }, { line: [0.2, -0.85, 0.55, -0.75, 0.55, -1.1] }],
    control: 'slide',
    controls: 'light',
    trust: 'checked',
    sources: [{ for: '8 to 20 kΩ at 10 lux, 1 MΩ in the dark, gamma 0.7, 100 mW, 150 V, size', title: 'GL5528 datasheet, CdS photoconductive cells', url: GL5528 }],
    body: { shape: 'photoresistor', mounts: 'board', legs: inRow(['1', '2']), size: [5.1, 4.3, 2] },
    facts: [
      ...facts(0, 'electrical', { 'Resistance at 10 lux': '8 to 20 kΩ (simulated as 10 kΩ)', 'Resistance in the dark': '1 MΩ or more', 'Light it sees best': 'green, 540 nm' }),
      ...facts(0, 'limits', { Voltage: '150 V', Heat: '100 mW' }),
    ],
    page: GL5528,
  },
  {
    type: 'thermistor',
    name: 'Thermistor (NTC, 10 kΩ)',
    category: 'sensor',
    about: 'A resistor that falls as it gets warmer: 10 kΩ at 25 °C.',
    words: ['ntc', 'temperature', 'thermometer', 'heat', 'mf52', '3950', 'sensor'],
    prefix: 'RT',
    pins: twoPins,
    props: [temperature(-40, 125)],
    shows: 'temperature',
    symbol: [...RESISTOR, { line: [-1.2, 0.9, -0.8, 0.9, 0.9, -0.9] }],
    control: 'slide',
    controls: 'temperature',
    trust: 'checked',
    sources: [
      { for: '10 kΩ at 25 °C, B 3950', title: '103/3950 NTC lookup table (Adafruit)', url: NTC },
      { for: 'model only: the resistance at each temperature, worked out with B. Far from 25 °C the table differs: 31.8 kΩ at 0 °C, here 33.6 kΩ. It stands 50 mW', title: ENGINE },
    ],
    body: { shape: 'thermistor', mounts: 'board', legs: inRow(['1', '2']), size: [3, 3, 5] },
    facts: facts(0, 'electrical', { 'Resistance at 25 °C': '10 kΩ', 'Resistance at 50 °C': '3.59 kΩ', 'B value': '3950 K' }),
    page: NTC,
  },
  {
    type: 'tmp36',
    name: 'TMP36 temperature sensor',
    category: 'sensor',
    about: 'Gives a voltage that follows the temperature: 0.5 V at 0 °C and 10 mV more for each degree.',
    words: ['temperature', 'thermometer', 'analog', 'tmp35', 'tmp37', 'lm35', 'heat', 'sensor'],
    prefix: 'U',
    ...moduleBox(
      [
        ['vcc', '+VS', '+VS (2.7 to 5.5 V)', 'power', 'The supply: 2.7 to 5.5 V.'],
        ['out', 'OUT', 'VOUT', 'output', 'The voltage to measure. Joins an analog input, for example A0.'],
        ground(),
      ],
      'TMP36',
    ),
    props: [temperature(-40, 125)],
    shows: 'temperature',
    control: 'slide',
    controls: 'temperature',
    trust: 'checked',
    sources: [{ for: 'pins, 0.75 V at 25 °C, 10 mV a degree, supply, limits', title: 'Analog Devices TMP35/TMP36/TMP37 datasheet', url: TMP36 }],
    body: to92(['vcc', 'out', 'gnd'], 'TMP36'),
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '2.7 to 5.5 V', Output: '0.75 V at 25 °C, 10 mV more for each °C', Range: '−40 to 125 °C', Accuracy: '±2 °C (typical)' }),
      ...facts(0, 'limits', { 'Supply voltage': '7 V' }),
      ...facts(0, 'package', { Package: 'TO-92' }),
    ],
    page: TMP36,
  },
  {
    type: 'ds18b20',
    name: 'DS18B20 thermometer',
    category: 'sensor',
    about: 'An exact digital thermometer on one wire. Several can share the same wire.',
    words: ['temperature', 'onewire', '1-wire', 'dallas', 'thermometer', 'digital', 'sensor'],
    prefix: 'U',
    ...moduleBox(
      [
        ground(),
        ['dq', 'DQ', 'DQ (data)', 'both', 'One wire for everything. It needs a resistor of 4.7 kΩ from here to the supply.'],
        ['vdd', 'VDD', 'VDD (3 to 5.5 V)', 'power', 'The supply: 3 to 5.5 V.'],
      ],
      'DS18B20',
    ),
    props: [temperature(-55, 125)],
    shows: 'temperature',
    control: 'slide',
    controls: 'temperature',
    trust: 'model-only',
    sources: [{ for: 'pins, supply, accuracy, 750 ms for 12 bits, 4.7 kΩ pull-up, what its commands do', title: 'Maxim DS18B20 datasheet', url: DS18B20 }],
    body: to92(['gnd', 'dq', 'vdd'], 'DS18B20'),
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '3 to 5.5 V', Range: '−55 to 125 °C', Accuracy: '±0.5 °C from −10 to 85 °C', 'Pull-up on DQ': '4.7 kΩ' }),
      ...facts(0, 'timing', { 'One measurement': 'up to 750 ms, with 12 bits' }),
      ...facts(0, 'package', { Package: 'TO-92' }),
    ],
    page: DS18B20,
  },
  {
    type: 'pir',
    name: 'HC-SR501 motion sensor (PIR)',
    category: 'sensor',
    about: `Gives 3.3 V for some seconds when a warm body moves in front of it.${READ_THE_LETTERS}`,
    words: ['pir', 'motion', 'movement', 'infrared', 'alarm', 'presence', 'hcsr501', 'sensor'],
    prefix: 'PIR',
    ...moduleBox(
      [vcc('5 to 12 V'), ['out', 'OUT', 'OUT (3.3 V when it sees something)', 'output', 'High when it has seen something move, low otherwise. Joins any digital pin.'], ground()],
      'PIR',
      { art: [{ arc: [1, 0.9, 1, 180, 360] }, { line: [0, 0.9, 2, 0.9] }] },
    ),
    props: [
      { kind: 'choice', key: 'motion', label: 'Somebody moves', default: '0', live: true, options: [{ value: '0', label: 'Nobody' }, { value: '2', label: '2 m away' }, { value: '6', label: '6 m away' }] },
      around('range', 'Sees up to', 'm', 5, 3, 7),
      around('delay', 'Stays on for', 's', 3, 3, 300),
      { kind: 'flag', key: 'repeats', label: 'Jumper at H: movement starts the time again', default: true, live: true },
    ],
    trust: 'model-only',
    sources: [
      { for: 'pins, 5 to 12 V, 3 V at the output, range, the two knobs and the jumper', title: 'PIR motion sensor guide (Adafruit)', url: PIR },
      { for: 'model only: in its first minute it goes off twice by itself, and after each time it is blind for 2.5 s', title: ENGINE },
    ],
    body: { shape: 'pir', mounts: 'beside', legs: inRow(['vcc', 'out', 'gnd']), size: [32, 24, 25], marking: 'HC-SR501' },
    facts: facts(0, 'electrical', { 'Supply voltage': '5 to 12 V', Output: '3 V when it sees something, 0 V otherwise', Range: 'up to 6 m, 110° by 70°' }),
    page: PIR,
  },
  {
    type: 'bme280',
    name: 'BME280 weather sensor',
    category: 'sensor',
    about: `Measures temperature, humidity and air pressure, over I2C at address 0x76.${READ_THE_LETTERS}`,
    words: ['weather', 'pressure', 'barometer', 'humidity', 'temperature', 'altitude', 'i2c', 'bosch', 'sensor'],
    prefix: 'U',
    ...moduleBox([SDA, SCL, ground(), ['vin', 'VIN', 'VIN (3.3 or 5 V)', 'power', 'The supply. The small board makes the lower voltage that the chip needs.']], 'BME280'),
    props: [temperature(-40, 85), around('humidity', 'Humidity', '%', 45, 0, 100), around('pressure', 'Air pressure', 'hPa', 1013, 300, 1100)],
    shows: 'temperature',
    control: 'slide',
    controls: 'temperature',
    trust: 'model-only',
    sources: [
      { for: 'what it measures and how exactly, its address, its registers', title: 'Bosch BME280 datasheet (BST-BME280-DS002)', url: BME280 },
      { for: 'model only: the small board with a regulator and pull-ups, and typical factory calibration numbers', title: ENGINE },
    ],
    body: { shape: 'module', mounts: 'board', legs: inRow(['sda', 'scl', 'gnd', 'vin']), size: [15, 12, 3], marking: 'BME280' },
    facts: facts(0, 'electrical', { 'Supply voltage of the chip': '1.71 to 3.6 V', Temperature: '−40 to 85 °C, ±0.5 °C', Humidity: '0 to 100 %, ±3 %', 'Air pressure': '300 to 1100 hPa, ±1.7 hPa', 'I2C address': '0x76, or 0x77 with SDO high' }),
    page: BME280,
  },
  {
    type: 'mpu6050',
    name: 'MPU-6050 tilt sensor',
    category: 'sensor',
    about: `Feels which way is down and how fast it turns, over I2C at address 0x68.${READ_THE_LETTERS}`,
    words: ['accelerometer', 'gyroscope', 'gyro', 'tilt', 'motion', 'imu', 'gy-521', 'gy521', 'i2c', 'balance', 'sensor'],
    prefix: 'U',
    ...moduleBox(
      [
        ['vcc', 'VCC', 'VCC (3.3 or 5 V)', 'power', 'The supply. The small board makes 3.3 V for the chip.'],
        ground(),
        SCL,
        SDA,
        ['xda', 'XDA', 'XDA (second bus)', 'both', 'For another sensor behind this one. Leave it open.'],
        ['xcl', 'XCL', 'XCL (second bus)', 'output', 'For another sensor behind this one. Leave it open.'],
        ['ad0', 'AD0', 'AD0 (address)', 'input', 'Open or low: address 0x68. High: 0x69, for a second one on the same wires.'],
        ['int', 'INT', 'INT (interrupt)', 'output', 'Tells the board that a new measurement is ready. Leave it open if the program does not use it.'],
      ],
      'MPU-6050',
    ),
    props: [around('x', 'Tilt about X', '°', 0, -90, 90), around('y', 'Tilt about Y', '°', 0, -90, 90)],
    shows: 'x',
    control: 'slide',
    controls: 'x',
    trust: 'model-only',
    sources: [
      { for: 'what it measures, its ranges, supply of the chip', title: 'InvenSense MPU-6000/MPU-6050 product specification (PS-MPU-6000A)', url: MPU6050 },
      { for: 'model only: the GY-521 board. Its motion processor (DMP) and the second bus are not simulated', title: ENGINE },
    ],
    body: { shape: 'module', mounts: 'board', legs: inRow(['vcc', 'gnd', 'scl', 'sda', 'xda', 'xcl', 'ad0', 'int']), size: [20.3, 15.6, 3], marking: 'MPU-6050' },
    facts: facts(0, 'electrical', { 'Supply voltage of the chip': '2.375 to 3.46 V', Acceleration: '±2, 4, 8 or 16 g', Turning: 'up to ±2000 °/s', 'Numbers at ±2 g': '16384 for 1 g' }),
    page: MPU6050,
  },
  {
    type: 'ds3231',
    name: 'DS3231 clock',
    category: 'sensor',
    about: `Keeps the time and date, also without power as long as its coin cell is in. I2C address 0x68.${READ_THE_LETTERS}`,
    words: ['rtc', 'clock', 'time', 'date', 'calendar', 'alarm', 'i2c', 'real-time', 'zs-042'],
    prefix: 'U',
    ...moduleBox(
      [
        ['k32', '32K', '32K (32 kHz)', 'output', 'A steady beat of 32768 a second. Leave it open if you do not need it.'],
        ['sqw', 'SQW', 'SQW (alarm)', 'output', 'Goes low at an alarm, or beats a square wave. Leave it open if you do not need it.'],
        SCL,
        SDA,
        ['vcc', 'VCC', 'VCC (3.3 or 5 V)', 'power', 'The supply: 2.3 to 5.5 V.'],
        ground(),
      ],
      'DS3231',
    ),
    props: [{ kind: 'flag', key: 'cell', label: 'Coin cell in it', default: true }, temperature(-40, 85)],
    trust: 'model-only',
    sources: [
      { for: 'what the pins do, and the supply', title: 'DS3231 breakout guide, pinouts (Adafruit)', url: DS3231 },
      { for: 'model only: the ZS-042 board with pull-ups, and the order of its pins, which is another one than on the board of that guide. With its cell in, it starts with the time of your computer; without, at the start of the year 2000', title: ENGINE },
    ],
    body: { shape: 'module', mounts: 'board', legs: inRow(['k32', 'sqw', 'scl', 'sda', 'vcc', 'gnd']), size: [38, 22, 14], marking: 'DS3231' },
    facts: facts(0, 'electrical', { 'Supply voltage': '2.3 to 5.5 V' }),
    page: DS3231,
  },
  {
    type: 'keypad',
    name: 'Keypad 4 × 4',
    category: 'switch',
    about: 'Sixteen buttons on eight wires. Each button joins one row to one column while it is held down.',
    words: ['keypad', 'keyboard', 'matrix', 'buttons', 'membrane', '4x4', 'code', 'lock'],
    prefix: 'KP',
    ...moduleBox(
      [
        ...[1, 2, 3, 4].map((n): ModulePin => [`r${n}`, `R${n}`, `R${n} (row ${n})`, 'passive', `Row ${n} from the top: ${KEYS.slice(4 * n - 4, 4 * n).join(', ')}.`]),
        ...[1, 2, 3, 4].map((n): ModulePin => [`c${n}`, `C${n}`, `C${n} (column ${n})`, 'passive', `Column ${n} from the left: ${KEYS.filter((_, i) => i % 4 === n - 1).join(', ')}.`]),
      ],
      'KEYPAD',
      { half: 4, art: KEYS.map((key, i) => ({ text: key, at: [-0.7 + 1.2 * (i % 4), -1.5 + 1.4 * (i >> 2)] as const, size: 0.8 })) },
    ),
    props: [held(KEYS)],
    trust: 'checked',
    sources: [
      { for: 'how the buttons join rows and columns, 24 V and 30 mA at most, size', title: '4x4 Matrix Membrane Keypad #27899 (Parallax)', url: KEYPAD },
      { for: 'model only: a pressed button has 60 Ω', title: ENGINE },
    ],
    body: { shape: 'keypad', mounts: 'beside', legs: inRow(['r1', 'r2', 'r3', 'r4', 'c1', 'c2', 'c3', 'c4']), size: [69, 76, 1] },
    facts: facts(0, 'limits', { Voltage: '24 V', Current: '30 mA' }),
    page: KEYPAD,
  },
  {
    type: 'joystick',
    name: 'Joystick',
    category: 'switch',
    about: `A stick with two potentiometers, left to right and up to down, and a button when you press it.${READ_THE_LETTERS}`,
    words: ['ky-023', 'stick', 'axis', 'game', 'analog', 'thumb', 'control'],
    prefix: 'JS',
    ...moduleBox(
      [
        ground(),
        ['vcc', '+5V', '+5V (the supply)', 'power', 'The supply of its two potentiometers. Give it 3.3 V with a 3.3 V board.'],
        ['vrx', 'VRx', 'VRx (left to right)', 'output', 'A voltage from 0 V to the supply, half of it in the middle. Joins an analog input.'],
        ['vry', 'VRy', 'VRy (up to down)', 'output', 'A voltage from 0 V to the supply, half of it in the middle. Joins an analog input.'],
        ['sw', 'SW', 'SW (button)', 'output', 'Joined to ground while the stick is pressed. Use INPUT_PULLUP.'],
      ],
      'JOYSTICK',
      { art: [{ circle: [1.1, 0.4, 1.1] }, { circle: [1.1, 0.4, 0.5] }] },
    ),
    props: [around('x', 'Left to right', '%', 0, -100, 100), around('y', 'Up to down', '%', 0, -100, 100), { kind: 'flag', key: 'pressed', label: 'Stick pressed', default: false, live: true }],
    control: 'slide',
    controls: 'x',
    trust: 'checked',
    sources: [
      { for: 'pins and how they are joined to a board', title: 'KY-023 joystick module (Joy-IT)', url: KY023 },
      { for: 'model only: two potentiometers of 10 kΩ, and the stick rests a little beside the middle', title: ENGINE },
    ],
    body: { shape: 'joystick', mounts: 'beside', legs: inRow(['gnd', 'vcc', 'vrx', 'vry', 'sw']), size: [34, 26, 32] },
    page: KY023,
  },
  {
    type: 'ir-remote',
    name: 'Infrared receiver and remote',
    category: 'sensor',
    about: `Receives the buttons of a small remote control. It understands remotes that send at 38 kHz.${READ_THE_LETTERS}`,
    words: ['ir', 'infrared', 'remote', 'receiver', 'vs1838b', 'tsop', 'nec', 'control', '38khz'],
    prefix: 'IR',
    ...moduleBox(
      [['out', 'OUT', 'OUT (signal)', 'output', 'High at rest, low while infrared light arrives. Joins any digital pin.'], ground(), vcc('2.7 to 5.5 V')],
      'IR',
      { art: [{ circle: [0.9, 0.2, 0.7] }] },
    ),
    props: [held(REMOTE)],
    trust: 'model-only',
    sources: [
      { for: 'supply 2.7 to 5.5 V, 38 kHz, 0.4 mA, limits', title: 'VS1838B infrared receiver module datasheet', url: VS1838 },
      { for: 'model only: the remote with 17 buttons sends the NEC code with address 0', title: ENGINE },
    ],
    body: { shape: 'ir-receiver', mounts: 'board', legs: inRow(['out', 'gnd', 'vcc']), size: [6.4, 5, 7], marking: 'VS1838B' },
    facts: [...facts(0, 'electrical', { 'Supply voltage': '2.7 to 5.5 V', Current: '0.4 mA (typical)', 'Light it hears': '38 kHz' }), ...facts(0, 'limits', { 'Supply voltage': '6 V' })],
    page: VS1838,
  },
];

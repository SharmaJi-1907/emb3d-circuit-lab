// Boards with a chip that works at 3.3 V and can run Python.
import type { PartDef } from '@anu/contract';
import { inTwoRows } from './body.ts';
import { drawn, gnd, usb, type Pin } from './boards.ts';

/** What else each GPIO of an RP2040 can be: it follows a pattern (RP2040 datasheet, table 2). */
function gp(n: number): Pin {
  const block = Math.floor(n / 4);
  const analog = n >= 26 ? `analog input ${n - 26}, ` : '';
  const i2c = `I2C${Math.floor(n / 2) % 2} ${n % 2 ? 'SCL' : 'SDA'}`;
  const spi = `SPI${Math.floor(block / 2) % 2} ${['RX', 'CSn', 'SCK', 'TX'][n % 4]}`;
  const uart = `UART${Math.floor((block + 1) / 2) % 2} ${['TX', 'RX', 'CTS', 'RTS'][n % 4]}`;
  return [`gp${n}`, `GP${n}`, `GP${n}${analog ? ` (${analog.slice(0, -2)})` : ''}`, `In or out at 3.3 V, never 5 V. It can also be ${analog}PWM, ${i2c}, ${spi} or ${uart}.`];
}
const gps = (...list: readonly number[]): Pin[] => list.map(gp);

const PICO_LEFT: readonly Pin[] = [...gps(0, 1), gnd(1), ...gps(2, 3, 4, 5), gnd(2), ...gps(6, 7, 8, 9), gnd(3), ...gps(10, 11, 12, 13), gnd(4), ...gps(14, 15)];
const PICO_RIGHT: readonly Pin[] = [
  ['vbus', 'VBUS', 'VBUS (the 5 V of USB)', 'Gives 5 V while USB is connected. Never lead it to a GP pin.'],
  ['vsys', 'VSYS', 'VSYS (1.8 to 5.5 V in)', 'Runs the board from a battery of 1.8 to 5.5 V when it is not on USB.'],
  gnd(7),
  ['3v3en', '3V3_EN', '3V3_EN (low switches the board off)', 'Leave it free. Joined to GND it switches the 3.3 V supply off. This is not simulated.'],
  ['3v3', '3V3', '3V3 (3.3 V out)', 'Gives 3.3 V for sensors and other parts, less than 300 mA.'],
  ['adcvref', 'ADC_VREF', 'ADC_VREF (analog reference)', 'Leave it free. The analog inputs measure from 0 to 3.3 V.'],
  gp(28),
  ['agnd', 'AGND', 'AGND (ground for the analog inputs)'],
  ...gps(27, 26),
  ['run', 'RUN', 'RUN (low starts the program again)', 'Joined to GND for a moment it starts the board again: a place for a reset button.'],
  gp(22),
  gnd(6),
  ...gps(21, 20, 19, 18),
  gnd(5),
  ...gps(17, 16),
];
const ids = (side: readonly Pin[]): string[] => side.map(([id]) => id);
/** As the pins are numbered on the board: 1 to 20 down the left side, 21 to 40 up the right one. */
const PICO_PINS = [...ids(PICO_LEFT), ...ids(PICO_RIGHT).reverse()];

/** What is printed beside a GPIO of the ESP32, and what a beginner has to know about it. */
const io = (n: number, about: string, label = `D${n}`, does = ''): Pin => [`gpio${n}`, label, `${label} (GPIO${n}${does})`, about];
const ONLY_IN = 'Input only: it cannot switch anything, and it has no pull resistor inside. Measures 0 to 3.3 V.';
const ANALOG = 'In or out at 3.3 V, never 5 V. PWM, and an analog input.';
const ANALOG_2 = `${ANALOG} The analog input does not work while Wi-Fi is on.`;
const PLAIN = 'In or out at 3.3 V, never 5 V. PWM.';
const LINK = 'Also the link to the computer over USB: leave it free if you can.';

/** From the end with the USB socket, which is drawn at the top. */
const ESP32_LEFT: readonly Pin[] = [
  ['3v3', '3V3', '3V3 (3.3 V out)', 'Gives 3.3 V for sensors and other parts.'],
  gnd(2),
  io(15, `${ANALOG_2} Read when the board starts.`),
  io(2, `${ANALOG_2} It also works the blue light on the board.`, 'D2', ', and the blue light on the board'),
  io(4, ANALOG_2),
  io(16, PLAIN, 'RX2'),
  io(17, PLAIN, 'TX2'),
  io(5, `${PLAIN} Read when the board starts: it must not be held low then.`),
  io(18, `${PLAIN} The usual SPI clock.`),
  io(19, `${PLAIN} The usual SPI MISO.`),
  io(21, `${PLAIN} The usual I2C SDA.`, 'D21', ', I2C SDA'),
  io(3, LINK, 'RX0', ', serial in'),
  io(1, LINK, 'TX0', ', serial out'),
  io(22, `${PLAIN} The usual I2C SCL.`, 'D22', ', I2C SCL'),
  io(23, `${PLAIN} The usual SPI MOSI.`),
];
const ESP32_RIGHT: readonly Pin[] = [
  ['vin', 'VIN', 'VIN (the 5 V of USB, or 5 V in)', 'Has the 5 V of USB, or takes 5 V when the board is not on USB.'],
  gnd(1),
  io(13, ANALOG_2),
  io(12, `${ANALOG_2} It must not be held high when the board starts.`),
  io(14, ANALOG_2),
  io(27, ANALOG_2),
  io(26, `${ANALOG_2} It can also put out a voltage (DAC).`),
  io(25, `${ANALOG_2} It can also put out a voltage (DAC).`),
  io(33, ANALOG),
  io(32, ANALOG),
  io(35, ONLY_IN, 'D35', ', input only'),
  io(34, ONLY_IN, 'D34', ', input only'),
  io(39, ONLY_IN, 'VN', ', input only'),
  io(36, ONLY_IN, 'VP', ', input only'),
  ['en', 'EN', 'EN (low switches the chip off)', 'Joined to GND for a moment it starts the board again, as its EN button does.'],
];
/** Down one side from the end with the antenna, and back up the other. */
const ESP32_PINS = [...ids(ESP32_RIGHT).reverse(), ...ids(ESP32_LEFT)];

export const boards3v3: readonly PartDef[] = [
  {
    type: 'pico',
    name: 'Raspberry Pi Pico',
    category: 'board',
    about: 'A small, cheap computer that runs your Python or Arduino program. It has 26 pins that work at 3.3 V, 3 of them analog inputs.',
    words: ['raspberry', 'pi', 'pico', 'rp2040', 'board', 'microcontroller', 'mcu', 'micropython', 'python', 'arm', 'program', 'code'],
    prefix: 'PICO',
    ...drawn('PICO', PICO_PINS, PICO_LEFT, PICO_RIGHT),
    // Its USB socket is on the left, over pin 1.
    body: { shape: 'board', mounts: 'gap', legs: inTwoRows(PICO_PINS, 7), size: [51, 21, 4] },
    props: usb,
    board: 'pico',
    trust: 'model-only',
    page: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html',
    sources: [
      { for: 'pins and their order, 1.8 to 5.5 V at VSYS, less than 300 mA from 3V3, the diode from VBUS to VSYS, the RT6150B regulator', title: 'Raspberry Pi Pico datasheet', url: 'https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf' },
      { for: 'what each pin can do, 12 mA at the strongest setting of a pin, 3.6 V at most on a pin', title: 'RP2040 datasheet (tables 2 and 646)', url: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf' },
      { for: 'how the program runs: the chip with both cores, its boot ROM and its 2 MB flash. It was tested against the datasheet, not against a real chip', title: 'rp2040-wasm 0.2.0', url: 'https://github.com/qs-1/rp2040-wasm' },
      { for: 'Python: the official build 1.29.0 for the Pico', title: 'MicroPython', url: 'https://micropython.org/download/RPI_PICO/' },
      { for: 'model only: a pin drives through 60 to 75 Ω, a pull resistor has 50 kΩ, the chip takes 25 mA', title: 'The simulator engine (Bredbord)' },
    ],
  },
  {
    type: 'esp32-devkit-v1',
    name: 'ESP32 DevKit V1',
    category: 'board',
    about: 'A computer with Wi-Fi and Bluetooth that runs your Python program here. It has 25 pins that work at 3.3 V. Its radio is not simulated.',
    words: ['esp32', 'espressif', 'devkit', 'doit', 'wroom', 'wifi', 'bluetooth', 'board', 'microcontroller', 'mcu', 'micropython', 'python', 'program', 'code'],
    prefix: 'ESP',
    ...drawn('ESP32', ESP32_PINS, ESP32_LEFT, ESP32_RIGHT),
    // Its antenna is on the left, its USB socket on the right.
    body: { shape: 'board', mounts: 'gap', legs: inTwoRows(ESP32_PINS, 10), size: [51.8, 28.2, 4.7] },
    props: usb,
    board: 'esp32-devkit-v1',
    trust: 'model-only',
    page: 'https://github.com/SmartArduino/SZDOITWiKi/wiki/ESP8266---ESP32',
    sources: [
      { for: 'which pin of the module goes to which pin of the board, the 3.3 V regulator (NCP1117), the blue light on GPIO2', title: 'DOIT, schematic of the ESP32 DevKit (a copy)', url: 'https://embedded-systems-design.github.io/overview-of-the-esp32-devkit-doit-v1/SchematicsforESP32.pdf' },
      { for: 'the pins of the module, 3.6 V at most on a pin, 28 mA into a pin', title: 'Espressif, ESP32-WROOM-32 datasheet v3.8', url: 'https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32_datasheet_en.pdf' },
      { for: 'inputs without pull resistors, pins that are read at the start, what each pin can do', title: 'Espressif, ESP32 Series datasheet v5.3', url: 'https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf' },
      { for: 'how the program runs: both processors, with the boot ROM of the chip', title: 'esp32sim 0.5.0, with the changes of Bredbord', url: 'https://github.com/mikroverk/esp32sim' },
      { for: 'Python: the official build 1.29.0 for the ESP32', title: 'MicroPython', url: 'https://micropython.org/download/ESP32_GENERIC/' },
      { for: 'model only: a pin drives through 25 to 33 Ω, a pull resistor has 45 kΩ, the chip takes 50 mA. The regulator is simulated as an LD1117V33', title: 'The simulator engine (Bredbord)' },
    ],
  },
];

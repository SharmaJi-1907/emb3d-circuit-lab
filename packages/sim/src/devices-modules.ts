// Sensors, screens, motors and their drivers, as parts of the engine. The engine calls them modules.
import type { NetPart } from '@anu/contract';
import { defOf } from '@anu/parts';
import type { Device } from './devices.ts';

type Around = (part: NetPart) => Record<string, number>;

/** Our pins, by their ids, in the order the engine has them. */
function pinsOf(type: string, ids: string): number[] {
  const ours = defOf(type)?.pins.map((p) => p.id) ?? [];
  return ids.split(' ').map((id) => {
    const pin = ours.indexOf(id);
    if (pin < 0) throw new Error(`${type} has no pin ${id}`);
    return pin;
  });
}

/** One engine part. `around` is what is round it for it to notice. */
const module = (type: string, def: string, ids: string, around?: Around): Device => ({
  pieces: [{ def, pins: pinsOf(type, ids), ...(around && { set: (part: NetPart) => ({ around: around(part) }) }) }],
});

/** Number props that the engine knows by the same name. It has a usual value for one that is missing. */
const same =
  (...keys: readonly string[]): Around =>
  ({ props }) =>
    Object.fromEntries(keys.flatMap((key) => (typeof props[key] === 'number' ? [[key, props[key]]] : [])));
const isOn = (part: NetPart, key: string): number => (part.props[key] === true ? 1 : 0);

/** Points inside a relay module: the lower end of its coil, and the base of its transistor. */
const [COIL, BASE] = [-2, -3];
const [RELAY_IN, RELAY_VCC, RELAY_GND, RELAY_NO, RELAY_COM, RELAY_NC] = pinsOf('relay-module', 'in vcc gnd no com nc') as [number, number, number, number, number, number];
const BASE_OHMS = 1000;

const i2c = 'gnd vcc sda scl';

/** By our type of part. */
export const MODULES: Readonly<Record<string, Device>> = {
  'hc-sr04': module('hc-sr04', 'sensor-hcsr04', 'vcc trig echo gnd', same('distance')),
  dht22: module('dht22', 'sensor-dht22', 'vcc data gnd', same('temperature', 'humidity')),
  dht11: module('dht11', 'sensor-dht11', 'vcc data gnd', same('temperature', 'humidity')),
  photoresistor: module('photoresistor', 'sensor-light', '1 2', same('light')),
  thermistor: module('thermistor', 'sensor-thermistor', '1 2', same('temperature')),
  tmp36: module('tmp36', 'sensor-tmp36', 'vcc out gnd', same('temperature')),
  ds18b20: module('ds18b20', 'sensor-ds18b20', 'gnd dq vdd', same('temperature')),
  pir: module('pir', 'sensor-pir', 'vcc out gnd', (p) => ({ ...same('range', 'delay')(p), motion: Number(p.props.motion) || 0, repeats: isOn(p, 'repeats') })),
  bme280: module('bme280', 'sensor-bme280', 'sda scl gnd vin', same('temperature', 'humidity', 'pressure')),
  mpu6050: module('mpu6050', 'sensor-mpu6050', 'int ad0 xcl xda sda scl gnd vcc', same('x', 'y')),
  ds3231: module('ds3231', 'sensor-ds3231', 'k32 sqw scl sda vcc gnd', (p) => ({ ...same('temperature')(p), cell: isOn(p, 'cell') })),
  keypad: module('keypad', 'keypad-4x4', 'r1 r2 r3 r4 c1 c2 c3 c4'),
  joystick: module('joystick', 'joystick-ky023', 'gnd vcc vrx vry sw', same('x', 'y')),
  'ir-remote': module('ir-remote', 'sensor-ir', 'out gnd vcc'),

  'lcd-1602-i2c': module('lcd-1602-i2c', 'lcd-1602-i2c', i2c, same('contrast')),
  'lcd-1602': module('lcd-1602', 'lcd-1602', 'vss vdd v0 rs rw e d0 d1 d2 d3 d4 d5 d6 d7 a k'),
  'oled-ssd1306': module('oled-ssd1306', 'oled-ssd1306', 'gnd vcc scl sda'),
  'pixel-strip': module('pixel-strip', 'pixels-ws2812-8', 'gnd din vcc dout'),
  'pixel-ring': module('pixel-ring', 'pixels-ws2812-16', 'gnd din vcc dout'),
  'led-matrix': module('led-matrix', 'matrix-max7219', 'dout vcc gnd din cs clk'),
  'four-digits': module('four-digits', 'tm1637', 'clk dio vcc gnd'),

  servo: module('servo', 'servo-sg90', 'gnd vcc signal'),
  stepper: module('stepper', 'stepper-28byj48', 'in1 in2 in3 in4 minus plus'),
  relay: module('relay', 'relay-5v', 'coil1 com1 nc1 no1 no2 nc2 com2 coil2'),
  'relay-module': {
    pieces: [
      { def: 'relay-5v', pins: [RELAY_VCC, RELAY_COM, RELAY_NC, RELAY_NO, -1, -1, -1, COIL] },
      // Emitter, base, collector.
      { def: '2N2222', pins: [RELAY_GND, BASE, COIL] },
      { def: 'resistor', pins: [RELAY_IN, BASE], set: () => ({ value: BASE_OHMS }) },
    ],
  },
  'buzzer-passive': module('buzzer-passive', 'buzzer-passive', 'plus minus'),
  speaker: module('speaker', 'speaker-8ohm', 'plus minus'),
  l293d: module('l293d', 'L293D', 'en12 1a 1y gnd1 gnd2 2y 2a vcc2 en34 3a 3y gnd3 gnd4 4y 4a vcc1'),
  uln2003a: module('uln2003a', 'ULN2003A', 'in1 in2 in3 in4 in5 in6 in7 gnd com out7 out6 out5 out4 out3 out2 out1'),
};

/** The button of a module that its props hold down, as the engine names it, or null. */
export function heldButton({ id, type, props }: NetPart): string | null {
  if (type === 'joystick') return props.pressed === true ? `${id}:stick` : null;
  if (type !== 'keypad' && type !== 'ir-remote') return null;
  return typeof props.held === 'string' && props.held !== 'none' ? `${id}:${props.held}` : null;
}

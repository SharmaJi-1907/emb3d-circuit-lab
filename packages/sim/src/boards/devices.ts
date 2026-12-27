// The boards that run a program, as parts of the engine.
import type { NetPart } from '@anu/contract';
import { defOf } from '@anu/parts';
import type { Device } from '../devices.ts';
import type { AvrName } from '../program.ts';

/** The 30 pins of the engine's Arduino Nano, by the ids of ours. The Uno has the same chip on it. */
const NANO = 'd1 d0 reset gnd1 d2 d3 d4 d5 d6 d7 d8 d9 d10 d11 d12 d13 3v3 aref a0 a1 a2 a3 a4 a5 a6 a7 5v reset gnd1 vin'.split(' ');
/** The pins of the engine's Arduino Mega. */
const MEGA = [
  ...Array.from({ length: 54 }, (_, n) => `d${n}`),
  ...Array.from({ length: 16 }, (_, n) => `a${n}`),
  ...'5v 3v3 gnd1 gnd2 vin reset aref'.split(' '),
];
/** The 40 pins of the engine's Pico. */
const PICO = [
  ...'gp0 gp1 gnd1 gp2 gp3 gp4 gp5 gnd2 gp6 gp7 gp8 gp9 gnd3 gp10 gp11 gp12 gp13 gnd4 gp14 gp15'.split(' '),
  ...'gp16 gp17 gnd5 gp18 gp19 gp20 gp21 gnd6 gp22 run gp26 gp27 agnd gp28 adcvref 3v3 3v3en gnd7 vsys vbus'.split(' '),
];
/** The 38 pins of the engine's ESP32 board. Ours has 30 of them: the rest are joined to nothing. */
const ESP32 = [
  ...'3v3 en gpio36 gpio39 gpio34 gpio35 gpio32 gpio33 gpio25 gpio26 gpio27 gpio14 gpio12 gnd1 gpio13 sd2 sd3 cmd vin'.split(' '),
  ...'clk sd0 sd1 gpio15 gpio2 gpio0 gpio4 gpio16 gpio17 gpio5 gpio18 gpio19 gnd2 gpio21 gpio3 gpio1 gpio22 gpio23 gnd1'.split(' '),
];

/** USB gives 5 V and at most this, amps (USB 2.0). */
export const USB = { volts: 5, limit: 0.5 };
export const onUsb = (part: NetPart): boolean => part.props.usb !== false;

/** Finds the pins of one of our parts by their ids. */
function pinsOf(type: string): { at(id: string): number; all(...ids: readonly string[]): number[]; io(which: RegExp): number[] } {
  const ids = defOf(type)?.pins.map((p) => p.id) ?? [];
  const at = (id: string): number => ids.indexOf(id);
  return { at, all: (...list) => list.map(at).filter((pin) => pin >= 0), io: (which) => ids.flatMap((id, pin) => (which.test(id) ? [pin] : [])) };
}

/**
 * An Arduino with an ATmega chip. On USB its 5V pin is held at 5 V. Without, it runs on what its 5V pin gets, or on
 * VIN through a regulator. The 3.3 V pin has a regulator of its own behind the 5 V.
 */
function arduino(type: string, def = 'nano', order = NANO, chip: AvrName = 'atmega328p'): Device {
  const { at, all, io } = pinsOf(type);
  const [v5, gnd] = [at('5v'), at('gnd1')];
  return {
    pieces: [
      { def, pins: order.map(at), set: (_, __, program) => program ?? {} },
      // The engine's pins are GND, OUT, IN, and IN, GND, OUT.
      { def: 'LD1117V33', pins: [gnd, at('3v3'), v5] },
      { def: 'L7805', pins: [at('vin'), gnd, v5], when: (p) => !onUsb(p) },
    ],
    joined: [all('gnd1', 'gnd2', 'gnd3', 'gnd4', 'gnd5'), all('5v', '5v2', '5v3', 'ioref')],
    gives: (p) => (onUsb(p) ? [{ plus: v5, minus: gnd, ...USB }] : []),
    // 20 mA from one pin: Arduino's tech specs. 50 mA from 3V3: its pinout sheets of the Uno (A000066), the Nano (A000005) and the Mega (A000067).
    board: { chip, light: at('d13'), supply: v5, v3: at('3v3'), ground: gnd, io: io(/^[da]\d+$/), pinAmps: 0.02, v3Amps: 0.05 },
  };
}

/** On USB, VBUS has 5 V and feeds VSYS through a diode. Without, VSYS takes 1.8 to 5.5 V. A regulator makes the chip's 3.3 V of it. */
function pico(type: string): Device {
  const { at, all, io } = pinsOf(type);
  const [vbus, vsys, v3, gnd] = [at('vbus'), at('vsys'), at('3v3'), at('gnd1')];
  return {
    pieces: [
      { def: 'pico', pins: PICO.map(at), set: (_, __, program) => program ?? {} },
      { def: '1N5819', pins: [vbus, vsys] },
      { def: 'RT6150B-33', pins: [vsys, gnd, v3] },
    ],
    joined: [all('gnd1', 'gnd2', 'gnd3', 'gnd4', 'gnd5', 'gnd6', 'gnd7', 'agnd')],
    gives: (p) => (onUsb(p) ? [{ plus: vbus, minus: gnd, ...USB }] : []),
    // RP2040 datasheet, table 646: 3.6 V and 12 mA at most. Pico datasheet: less than 300 mA from 3V3.
    board: { chip: 'rp2040', light: null, supply: v3, v3, ground: gnd, io: io(/^gp\d+$/), most: 3.6, pinAmps: 0.012, v3Amps: 0.3 },
  };
}

/** VIN has the 5 V of USB, or takes it from elsewhere. A regulator makes the 3.3 V of the chip from it. */
function esp32(type: string): Device {
  const { at, all, io } = pinsOf(type);
  const [vin, v3, gnd] = [at('vin'), at('3v3'), at('gnd1')];
  return {
    pieces: [
      { def: 'esp32', pins: ESP32.map(at), set: (_, __, program) => program ?? {} },
      { def: 'LD1117V33', pins: [gnd, v3, vin] },
    ],
    joined: [all('gnd1', 'gnd2')],
    gives: (p) => (onUsb(p) ? [{ plus: vin, minus: gnd, ...USB }] : []),
    // ESP32-WROOM-32 datasheet: 3.6 V at most, 28 mA into a pin. Its regulator can give more than USB has.
    board: { chip: 'esp32', light: null, supply: v3, v3, ground: gnd, io: io(/^gpio\d+$/), most: 3.6, pinAmps: 0.028, v3Amps: USB.limit },
  };
}

export const BOARD_DEVICES: Readonly<Record<string, Device>> = {
  'arduino-uno': arduino('arduino-uno'),
  'arduino-nano': arduino('arduino-nano'),
  'arduino-mega': arduino('arduino-mega', 'mega', MEGA, 'atmega2560'),
  pico: pico('pico'),
  'esp32-devkit-v1': esp32('esp32-devkit-v1'),
};

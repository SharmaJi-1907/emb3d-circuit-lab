// The first circuits: a battery and a few parts.
import type { Example } from './example.ts';

export const BASICS: readonly Example[] = [
  {
    id: 'led',
    group: 'basics',
    name: 'Light an LED',
    about: 'A battery, a resistor and an LED.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 }, props: { ohms: 470 } },
      led: { type: 'led', at: { x: 10, y: 4 }, turn: 1 },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'led.a'],
      ['led.k', 'battery.minus', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
  },
  {
    id: 'divider',
    group: 'basics',
    name: 'Share a voltage',
    about: 'Two resistors split 9 V into two parts.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 5 } },
      top: { type: 'resistor', at: { x: 8, y: 3 }, turn: 1, props: { ohms: 1000 } },
      bottom: { type: 'resistor', at: { x: 8, y: 8 }, turn: 1, props: { ohms: 2200 } },
      ground: { type: 'ground', at: { x: 0, y: 12 } },
    },
    wires: [
      ['battery.plus', 'top.1', { x: 0, y: 0 }, { x: 8, y: 0 }],
      ['top.2', 'bottom.1'],
      ['bottom.2', 'battery.minus', { x: 8, y: 11 }, { x: 0, y: 11 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'battery.plus', 2: 'bottom.1' },
  },
  {
    id: 'charging',
    group: 'basics',
    name: 'Fill a capacitor',
    about: 'Watch its voltage climb on the oscilloscope.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 }, props: { volts: 5 } },
      resistor: { type: 'resistor', at: { x: 5, y: 0 }, props: { ohms: 10_000 } },
      capacitor: { type: 'capacitor', at: { x: 10, y: 4 }, turn: 1, props: { farads: 1e-4 } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'resistor.1', { x: 0, y: 0 }],
      ['resistor.2', 'capacitor.1'],
      ['capacitor.2', 'battery.minus', { x: 10, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
    probes: { 1: 'battery.plus', 2: 'capacitor.1' },
    scope: { time: 0.5, volts: 2 },
  },
  {
    id: 'button',
    group: 'basics',
    name: 'Press a button',
    about: 'Hold the button down to light the LED.',
    parts: {
      battery: { type: 'battery', at: { x: 0, y: 4 } },
      button: { type: 'push-button', at: { x: 4, y: 0 } },
      resistor: { type: 'resistor', at: { x: 10, y: 0 }, props: { ohms: 470 } },
      led: { type: 'led', at: { x: 15, y: 4 }, turn: 1, props: { colour: 'green' } },
      ground: { type: 'ground', at: { x: 0, y: 9 } },
    },
    wires: [
      ['battery.plus', 'button.1', { x: 0, y: 0 }],
      ['button.2', 'resistor.1'],
      ['resistor.2', 'led.a'],
      ['led.k', 'battery.minus', { x: 15, y: 8 }, { x: 0, y: 8 }],
      ['ground.gnd', 'battery.minus'],
    ],
  },
];

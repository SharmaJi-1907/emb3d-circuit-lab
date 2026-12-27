// Circuits with a Raspberry Pi Pico and a program in MicroPython. A test runs each program on the simulated Pico.
import type { Example } from './example.ts';

/** A Pico on USB with its ground sign, and an LED with its resistor on GP16. 330 Ω lets about 4 mA through. */
const PICO_WITH_LED: Pick<Example, 'parts' | 'wires'> = {
  parts: {
    pico: { type: 'pico', at: { x: 0, y: 0 } },
    ground: { type: 'ground', at: { x: -8, y: -7 } },
    resistor: { type: 'resistor', at: { x: 9, y: 10 }, props: { ohms: 330 } },
    led: { type: 'led', at: { x: 14, y: 10 } },
    ledground: { type: 'ground', at: { x: 18, y: 12 } },
  },
  wires: [
    ['pico.gnd1', 'ground.gnd'],
    ['pico.gp16', 'resistor.1'],
    ['resistor.2', 'led.a'],
    ['led.k', 'ledground.gnd', { x: 18, y: 10 }],
  ],
};

export const WITH_PICO: readonly Example[] = [
  {
    id: 'pico-blink',
    group: 'python',
    name: 'Blink in Python',
    about: 'Six lines of MicroPython switch an LED on and off.',
    ...PICO_WITH_LED,
    file: 'main.py',
    code: `# Blink: the LED on GP16 goes on and off, once a second.
from machine import Pin
from time import sleep

led = Pin(16, Pin.OUT)

while True:
    led.toggle()
    sleep(0.5)
`,
  },
  {
    id: 'pico-knob',
    group: 'python',
    name: 'Read a knob in Python',
    about: 'The program measures a voltage and sets the brightness of an LED.',
    parts: {
      ...PICO_WITH_LED.parts,
      knob: { type: 'potentiometer', at: { x: 13, y: 0 }, turn: 3, props: { position: 30 } },
      knobground: { type: 'ground', at: { x: 13, y: 4 } },
    },
    wires: [...PICO_WITH_LED.wires, ['pico.gp26', 'knob.w'], ['pico.3v3', 'knob.2', { x: 13, y: -5 }], ['knob.1', 'knobground.gnd']],
    file: 'main.py',
    code: `# A knob that dims an LED.
# The knob gives GP26 a voltage from 0 to 3.3 V. The Pico reads it as a number from 0 to 65535.
from machine import ADC, PWM, Pin
from time import sleep

knob = ADC(26)
led = PWM(Pin(16), freq=1000)

while True:
    turned = knob.read_u16()
    led.duty_u16(turned)                        # 0 is dark, 65535 is full
    print(round(turned / 65535 * 3.3, 2), "V")  # read it in the serial monitor
    sleep(0.1)
`,
  },
];

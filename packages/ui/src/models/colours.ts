// The colours of real parts: epoxy, tin, ceramic, the sleeves of capacitors. These are what the things look like,
// not colours of the window, so they are constants; here, in one place.
export const C = {
  // Metals.
  tin: 0xc9ccd2,
  steel: 0xb4b8c0,
  gold: 0xd9b45a,
  copper: 0xc47a45,
  brass: 0xc9a44c,
  // Bodies.
  epoxy: 0x1d1f23,
  epoxyDark: 0x0e0f11,
  /** The body of a DIP: a little lighter than it is, so that its edges show on the dark ground of the Library too. */
  dip: 0x3b3e46,
  chipInk: 0xc8ccd3,
  /** What a laser leaves on black plastic: a dull grey. */
  laser: 0xa4a8b0,
  black: 0x17181b,
  charcoal: 0x2a2c31,
  grey: 0x7d8189,
  lightGrey: 0xb9bdc6,
  white: 0xf1f0ec,
  cream: 0xe9e4d4,
  // Passive parts.
  resistorTan: 0xd9bf94,
  resistorBlue: 0x6fa6c9,
  ceramic: 0xd58a2c,
  filmRed: 0xb5382c,
  sleeveBlue: 0x24467e,
  sleeveBlack: 0x202227,
  sleeveStripe: 0xc8d3e8,
  ferrite: 0x34363b,
  enamel: 0xb4622c,
  glass: 0xe2a370,
  glassBand: 0x1a1a1a,
  diodeBand: 0xc9ccd2,
  // Switches, knobs and controls.
  potBlue: 0x2563b8,
  knob: 0xf3f3f0,
  buttonRed: 0xd94141,
  switchRed: 0xc93a36,
  switchBlue: 0x2a62cf,
  lever: 0xf4f3ef,
  // Lights.
  ledRed: 0xff2d2d,
  ledGreen: 0x2bd65a,
  ledYellow: 0xffcf2e,
  ledBlue: 0x2f7dff,
  ledWhite: 0xeef4ff,
  ledOrange: 0xff8a1f,
  ledPink: 0xff5fb0,
  ledClear: 0xe8ecf2,
  /** A segment or dot that is not lit. */
  off: 0x555861,
  displayFace: 0x202227,
  // Small boards.
  pcbGreen: 0x1f6b45,
  pcbBlue: 0x1d4f91,
  pcbRed: 0xa6262b,
  pcbBlack: 0x18191c,
  pcbPurple: 0x4b2a7a,
  silk: 0xf2f2ee,
  lcdGreen: 0xa9c937,
  lcdBlue: 0x1f47c9,
  lcdInk: 0x1c2a12,
  oledOn: 0x8fd8ff,
  screenOff: 0x07080a,
  // Sensors, motors and power.
  sensorBlue: 0x3f86c9,
  sensorWhite: 0xf5f5f2,
  dome: 0xf2f0ea,
  mesh: 0x9a9da3,
  servoBlue: 0x2c5fc0,
  motorCan: 0xc3c6cc,
  motorCap: 0xf0efe8,
  relayBlue: 0x2a6ec7,
  batteryBlack: 0x1c1e23,
  batteryCopper: 0xd5862a,
  batteryGreen: 0x2f8a4d,
  wireRed: 0xd3343f,
  wireBlack: 0x2a2c30,
  cds: 0xd8532c,
  leadBrown: 0x6b3a1c,
  leadOrange: 0xe8772d,
  leadYellow: 0xe9c41d,
  leadPink: 0xe58fb0,
  meterCase: 0xf2b824,
  meterGlass: 0x9aa58f,
  meterGhost: 0x899480,
  // More for switches, power and motors: add above this line.
  // More for displays and sensors: add above this line.
  // The colour bands of a resistor, 0 to 9, then gold and silver.
  bands: [0x17181b, 0x6b3a1c, 0xd62b2b, 0xe8761e, 0xe9c41d, 0x2c9a52, 0x2a62cf, 0x7a52d1, 0x8b8f97, 0xf4f3ef, 0xc9a13b, 0xb9bdc6],
} as const;

/** A colour as a canvas wants it. */
export const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

const LED_TINTS: Readonly<Record<string, number>> = { red: C.ledRed, yellow: C.ledYellow, green: C.ledGreen, blue: C.ledBlue, white: C.ledWhite, orange: C.ledOrange, pink: C.ledPink };

/** What an LED of this colour looks like. A colour nobody knows is red, the most common one. */
export const ledTint = (name: string): number => LED_TINTS[name] ?? C.ledRed;

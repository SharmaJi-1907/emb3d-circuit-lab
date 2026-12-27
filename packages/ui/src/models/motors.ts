// Things that move or make a sound: a small DC motor, a servo, a stepper, a buzzer and a speaker.
import { ExtrudeGeometry, LatheGeometry, Shape, Vector2 } from 'three';
import { C } from './colours.ts';
import { RAD, shared, unitBox, unitRod, type Maker, type Makers } from './kit.ts';


/** A circle with its top and bottom cut flat: the can of a small motor, seen from its end. */
function flatRound(r: number, half: number): Shape {
  const a = Math.asin(Math.min(0.98, half / r));
  const shape = new Shape();
  shape.absarc(0, 0, r, -a, a, false);
  shape.absarc(0, 0, r, Math.PI - a, Math.PI + a, false);
  shape.closePath();
  return shape;
}

/** A small DC motor (size 130) lying down, its shaft to the right. An arm on the shaft shows that it turns. */
const motor: Maker = (kit, ask) => {
  const shaft = 9;
  // The size is given with the shaft or, as the data sheets do, for the can alone.
  const whole = ask.long >= 30;
  const body = whole ? ask.long - shaft : ask.long;
  const x0 = whole ? -ask.long / 2 : -body / 2;
  const cap = Math.min(5, body * 0.2);
  const r = ask.wide / 2;
  const half = Math.min(ask.high / 2, r * 0.98);
  const section = flatRound(r, half);
  const along = [0, Math.PI / 2, 0] as const;
  kit.shape('metal', C.motorCan, new ExtrudeGeometry(section, { depth: body - cap, bevelEnabled: false, curveSegments: 16 }), x0 + cap, half, 0, along);
  kit.shape('satin', C.motorCap, new ExtrudeGeometry(section, { depth: cap, bevelEnabled: false, curveSegments: 16 }), x0, half, 0, along, [0.97, 0.97, 1]);
  const flat = Math.sqrt(r * r - half * half);
  for (const z of [-flat * 0.5, flat * 0.5]) kit.box('matte', C.black, body * 0.22, 0.06, flat * 0.34, x0 + cap + (body - cap) * 0.45, half * 2 + 0.03, z);
  kit.rod('metal', C.steel, Math.min(3, half * 0.4), 1.6, x0 + body + 0.8, half, 0, { along: 'x' });
  kit.rod('metal', C.brass, 1.6, 0.5, x0 + body + 1.8, half, 0, { along: 'x' });
  kit.rod('metal', C.steel, 1, shaft, x0 + body + shaft / 2, half, 0, { along: 'x' });
  for (const [id, side] of [['plus', -1], ['minus', 1]] as const) {
    kit.box('metal', C.copper, 2.8, 0.4, 2, x0 - 1.4, half, side * r * 0.55);
    kit.pin(id, x0 - 2.6, half, side * r * 0.55);
  }
  kit.rod('gloss', C.buttonRed, 0.9, 0.1, x0 - 0.03, half + half * 0.5, -r * 0.55, { along: 'x' });
  const spin = kit.frame(x0 + body + shaft - 1.6, half, 0);
  const hub = spin.piece('satin', C.white, unitRod());
  hub.rotation.z = -Math.PI / 2;
  hub.scale.set(2, 2.6, 2);
  spin.piece('satin', C.white, unitBox()).scale.set(1.2, Math.min(12, ask.high * 0.8), 2.4);
  let turned = 0;
  return {
    looks: [],
    live(state) {
      if (state.degrees === turned) return false;
      turned = state.degrees;
      spin.group.rotation.x = turned * RAD;
      return true;
    },
  };
};

/** The one-armed horn of a small servo, lying flat with its hub at the origin and its arm along +x. */
const hornShape = (): ExtrudeGeometry =>
  shared('servo-horn', () => {
    const outline = new Shape();
    outline.absarc(0, 0, 3.4, 1.3, 2 * Math.PI - 1.3, false);
    outline.absarc(14.5, 0, 1.9, -1.45, 1.45, false);
    outline.closePath();
    return new ExtrudeGeometry(outline, { depth: 1.5, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);
  });

const SERVO_LEADS = [C.leadBrown, C.wireRed, C.leadOrange];

/** A micro servo (SG90) standing up: the horn turns with `degrees`, 0 to 180, and points along the case at 90. */
const servo: Maker = (kit, ask) => {
  // The length is given with the ears or for the case alone.
  const long = ask.long > 26 ? ask.long * (22.5 / 32.3) : ask.long;
  const wide = ask.wide;
  const high = Math.min(22.7, ask.high * 0.73);
  const sx = long / 2 - wide / 2;
  kit.box('satin', C.servoBlue, long, high, wide, 0, high / 2, 0);
  kit.box('satin', C.servoBlue, long + 9.8, 2.5, wide, 0, high * 0.76, 0);
  for (const y of [high * 0.28, high * 0.9]) kit.box('matte', C.epoxy, long + 0.08, 0.12, wide + 0.08, 0, y, 0);
  for (const end of [-1, 1]) kit.rod('matte', C.black, 1.1, 2.56, end * (long / 2 + 2.6), high * 0.76, 0);
  kit.rod('satin', C.servoBlue, wide * 0.48, 4, sx, high + 2, 0);
  kit.rod('satin', C.servoBlue, 2.7, 4, sx - wide * 0.72, high + 2, 0);
  kit.rod('satin', C.white, 2.4, 3, sx, high + 5.5, 0);
  kit.rod('metal', C.steel, 1.2, 0.5, sx, high + 8.05, 0);
  kit.print(ask.body.marking ?? '', long * 0.7, high * 0.26, 0, high * 0.55, wide / 2 + 0.03, { ink: C.silk, size: 0.7, turn: [Math.PI / 2, 0, 0] });
  const ids = ask.def.pins.map((p) => p.id);
  const plug = -long / 2 - 14;
  ids.forEach((id, i) => {
    const z = (i - (ids.length - 1) / 2) * 2.54;
    const close = (i - (ids.length - 1) / 2) * 1.3;
    kit.wire('satin', SERVO_LEADS[i % SERVO_LEADS.length] ?? C.wireBlack, [[-long / 2 + 0.5, 2.4, close], [-long / 2 - 3, 1.2, close], [plug + 5, 1, z], [plug + 1, 1.3, z]], 0.55);
    kit.pin(id, plug - 6.2, 1.3, z);
  });
  kit.box('satin', C.black, 12, 2.6, ids.length * 2.54 + 0.2, plug - 0.2, 1.3, 0);
  const horn = kit.frame(sx, high + 6.3, 0);
  horn.piece('satin', C.white, hornShape());
  let shown = 90;
  return {
    looks: [],
    live(state) {
      if (state.degrees === shown) return false;
      shown = state.degrees;
      horn.group.rotation.y = (shown - 90) * RAD;
      return true;
    },
  };
};

const STEPPER_LEADS = [C.switchBlue, C.leadPink, C.leadYellow, C.leadOrange, C.wireRed];

/** A small geared stepper (28BYJ-48) on its back: a steel can with two ears, and the shaft off the middle. */
const stepper: Maker = (kit, ask) => {
  const r = ask.wide / 2;
  const can = Math.min(19, ask.high * 0.66);
  const rise = Math.max(4, ask.high - can);
  const ear = Math.max(0, ask.long / 2 - 3.5);
  const sz = -r * 0.57;
  kit.rod('metal', C.motorCan, r, can, 0, can / 2, 0);
  kit.box('metal', C.motorCan, ear * 2, 0.8, 7, 0, can - 0.4, 0);
  for (const end of [-1, 1]) {
    kit.rod('metal', C.motorCan, 3.5, 0.8, end * ear, can - 0.4, 0);
    kit.rod('matte', C.black, 2.1, 0.86, end * ear, can - 0.4, 0);
  }
  kit.rod('metal', C.steel, 4.5, 1.5, 0, can + 0.75, sz);
  kit.rod('metal', C.brass, 2.5, rise * 0.45, 0, can + 1.5 + rise * 0.225, sz);
  kit.box('satin', C.relayBlue, 14.6, can * 0.9, 6, 0, can * 0.5, r + 1.5);
  kit.print(ask.body.marking ?? '', r * 1.3, 3, 0, can + 0.02, r * 0.4, { ink: C.epoxy, size: 0.75 });
  const ids = ask.def.pins.map((p) => p.id);
  const plug = r + 9.5;
  ids.forEach((id, i) => {
    const x = (i - (ids.length - 1) / 2) * 2.5;
    const close = (i - (ids.length - 1) / 2) * 1.3;
    kit.wire('satin', STEPPER_LEADS[i % STEPPER_LEADS.length] ?? C.wireBlack, [[close, 3.5, r + 4], [close, 1.6, r + 6], [x, 1.4, plug - 1.5], [x, 2, plug]], 0.5);
    kit.pin(id, x, 2.2, plug + 5.6);
  });
  kit.box('satin', C.white, ids.length * 2.5 + 1, 4.5, 5.5, 0, 2.25, plug + 2.6);
  // The shaft is flat on two sides at its end: that is what shows it turning.
  const tip = kit.piece('metal', C.brass, unitBox(), 0, can + 1.5 + rise * 0.45 + (rise * 0.55 - 1.5) / 2, sz);
  tip.scale.set(3, rise * 0.55 - 1.5, 4.9);
  let turned = 0;
  return {
    looks: [],
    live(state) {
      if (state.degrees === turned) return false;
      turned = state.degrees;
      tip.rotation.y = -turned * RAD;
      return true;
    },
  };
};

/** A buzzer: a black drum with the sound hole on top and a plus sign over its plus leg. */
const buzzer: Maker = (kit, ask) => {
  const r = Math.min(ask.long, ask.wide) / 2;
  const lift = 0.3;
  const high = ask.high - lift;
  kit.rod('satin', C.black, r, high, ask.cx, lift + high / 2, ask.cz);
  kit.rod('satin', C.charcoal, r * 0.9, 0.2, ask.cx, lift + high + 0.05, ask.cz);
  kit.rod('matte', C.epoxyDark, r * 0.2, 0.22, ask.cx, lift + high + 0.06, ask.cz);
  for (const leg of ask.legs) kit.leg(leg.x, leg.z, lift + 0.2, 0.3);
  const plus = ask.legs.find((leg) => leg.pin === 'plus') ?? ask.legs[0];
  if (plus) kit.print(ask.body.marking ?? '+', r * 0.5, r * 0.5, ask.cx + Math.sign(plus.x - ask.cx || -1) * r * 0.6, lift + high + 0.17, ask.cz, { ink: C.silk, size: 0.95 });
  return { looks: [] };
};

const lathe = (points: readonly (readonly [number, number])[]): LatheGeometry => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 40);

/** A small flat speaker lying face up: a metal rim, the dark cone and its dust cap, and two solder tags. */
const speaker: Maker = (kit, ask) => {
  const r = Math.min(ask.long, ask.wide) / 2;
  const h = ask.high;
  // Each profile goes round the outside of its piece, so that the dish of the cone faces up.
  kit.shape('metal', C.steel, lathe([[0, 0], [r * 0.7, 0], [r, h * 0.15], [r, h], [r * 0.9, h]]));
  kit.shape('satin', C.charcoal, lathe([[r * 0.9, h], [r * 0.82, h * 0.86], [r * 0.34, h * 0.32]]));
  kit.shape('satin', C.black, lathe([[r * 0.34, h * 0.32], [r * 0.22, h * 0.52], [0, h * 0.6]]));
  for (const [id, x] of [['plus', -r * 0.3], ['minus', r * 0.3]] as const) {
    kit.box('metal', C.brass, 2.2, 0.4, 3.4, x, h * 0.2, r + 0.9);
    kit.pin(id, x, h * 0.2 + 0.2, r + 2.2);
  }
  kit.print('+', 2.4, 2.4, -r * 0.3, h + 0.02, r * 0.93, { ink: C.epoxy, size: 0.95 });
  return { looks: [] };
};

export const motors: Makers = { motor, servo, stepper, buzzer, speaker };

// Things the user works by hand: buttons, switches, knobs, a joystick, a keypad; and the relay, a switch worked by a coil.
import { InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { C, css } from './colours.ts';
import { PITCH, RAD, unitBox, unitRod, type Ask, type Kit, type Maker, type Makers } from './kit.ts';


/** The flag a switch stands for: the one a click changes, or else its first. */
const flagOf = (ask: Ask): string => ask.def.controls ?? ask.def.props.find((p) => p.kind === 'flag')?.key ?? 'closed';

/** A flat leg at every hole, joined to the side of a body that is narrower than its rows of holes. */
function bentLegs(kit: Kit, ask: Ask, top: number, halfWide: number): void {
  for (const leg of ask.legs) {
    kit.blade(leg.x, leg.z, top, 0.7, 0.3);
    const reach = Math.abs(leg.z - ask.cz) - halfWide;
    if (reach > 0.05) kit.box('metal', C.tin, 0.7, 0.3, reach + 0.3, leg.x, top, leg.z + (Math.sign(ask.cz - leg.z) * reach) / 2);
  }
}

/** A row of gold pins in black plastic on a small board, standing up or bent to the left. A wire meets each pin at its tip. */
function header(kit: Kit, ids: readonly string[], x: number, y: number, z: number, way: 'up' | 'left'): void {
  const n = ids.length;
  if (way === 'up') kit.box('satin', C.black, n * PITCH, 2.5, 2.5, x, y + 1.25, z);
  else kit.box('satin', C.black, 2.5, 2.5, n * PITCH, x, y + 1.25, z);
  ids.forEach((id, i) => {
    const at = (i - (n - 1) / 2) * PITCH;
    if (way === 'up') {
      kit.box('metal', C.gold, 0.64, 8.5, 0.64, x + at, y + 4.25, z);
      kit.pin(id, x + at, y + 8.5, z);
    } else {
      kit.box('metal', C.gold, 0.64, 0.64, 0.64, x, y + 2.8, z + at);
      kit.box('metal', C.gold, 7, 0.64, 0.64, x - 3.5, y + 1.25, z + at);
      kit.pin(id, x - 7, y + 1.25, z + at);
    }
  });
}

/** A tact switch, 6 mm: the cap goes down while it is held. */
const button: Maker = (kit, ask) => {
  const lift = 0.4;
  const base = Math.min(3.5, ask.high * 0.75);
  const top = lift + base + 0.3;
  const cap = Math.max(0.8, ask.high - base - 0.3);
  kit.box('satin', C.epoxy, ask.long, base, ask.wide, ask.cx, lift + base / 2, ask.cz);
  kit.box('metal', C.lightGrey, ask.long, 0.3, ask.wide, ask.cx, top - 0.15, ask.cz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.rod('matte', C.black, 0.45, 0.2, ask.cx + sx * ask.long * 0.38, top + 0.1, ask.cz + sz * ask.wide * 0.38);
  kit.rod('satin', C.black, Math.min(ask.long, ask.wide) * 0.36, 0.25, ask.cx, top + 0.12, ask.cz);
  bentLegs(kit, ask, 1.3, ask.wide / 2);
  const knob = kit.piece('satin', C.buttonRed, unitRod(), ask.cx, top + cap / 2, ask.cz);
  knob.scale.set(Math.min(ask.long, ask.wide) * 0.29, cap, Math.min(ask.long, ask.wide) * 0.29);
  let down = false;
  return {
    looks: [],
    live(state) {
      if (state.pressed === down) return false;
      down = state.pressed;
      knob.position.y = top + cap / 2 - (down ? Math.min(0.45, cap * 0.4) : 0);
      return true;
    },
  };
};

/** A push switch that stays in: the cap sits lower while its flag is true. */
const pushSwitch: Maker = (kit, ask) => {
  const key = flagOf(ask);
  const lift = 0.3;
  const base = Math.min(7, ask.high * 0.6);
  const rise = ask.high - base;
  const capHigh = Math.min(4, rise * 0.55);
  const travel = Math.min(1.5, rise * 0.3);
  kit.box('satin', C.epoxy, ask.long, base, ask.wide, ask.cx, lift + base / 2, ask.cz);
  kit.box('satin', C.charcoal, ask.long * 0.6, 0.5, ask.wide * 0.6, ask.cx, lift + base + 0.25, ask.cz);
  bentLegs(kit, ask, 1, ask.wide / 2);
  const plunger = kit.frame(ask.cx, lift + base, ask.cz);
  plunger.piece('satin', C.white, unitBox(), 0, (rise - capHigh) / 2, 0).scale.set(ask.long * 0.42, rise - capHigh + 0.2, ask.wide * 0.42);
  plunger.piece('satin', C.switchBlue, unitBox(), 0, rise - capHigh / 2, 0).scale.set(ask.long * 0.78, capHigh, ask.wide * 0.78);
  const show = (on: boolean): void => void (plunger.group.position.y = lift + base - (on ? travel : 0));
  show(ask.flag(key, false));
  return { looks: [key], change: (next) => (show(next.flag(key, false)), true) };
};

/** A slide switch in a metal can: the lever stands at the right while its flag is true. */
const slideSwitch: Maker = (kit, ask) => {
  const key = flagOf(ask);
  const can = Math.min(4.7, ask.high * 0.6);
  const slot = ask.long * 0.5;
  const travel = slot / 2 - 1.1;
  kit.box('satin', C.black, ask.long - 0.4, 0.8, ask.wide - 0.3, ask.cx, 0.5, ask.cz);
  kit.box('metal', C.steel, ask.long, can - 0.9, ask.wide, ask.cx, 0.9 + (can - 0.9) / 2, ask.cz);
  kit.box('matte', C.black, slot, 0.08, ask.wide * 0.44, ask.cx, can + 0.04, ask.cz);
  for (const leg of ask.legs) kit.blade(leg.x, leg.z, 0.6, 0.6, 0.3);
  const lever = kit.piece('satin', C.black, unitBox(), ask.cx, can + (ask.high - can) / 2 - 0.2, ask.cz);
  lever.scale.set(2, ask.high - can + 0.4, ask.wide * 0.4);
  const show = (right: boolean): void => void (lever.position.x = ask.cx + (right ? travel : -travel));
  show(ask.flag(key, false));
  return { looks: [key], change: (next) => (show(next.flag(key, false)), true) };
};

const place = new Matrix4();

/** A row of small switches in a red body. On is away from the viewer, where "ON" is printed. */
const dipSwitch: Maker = (kit, ask) => {
  const flags = ask.def.props.filter((p) => p.kind === 'flag').map((p) => p.key);
  const n = Math.max(1, flags.length || Math.floor(ask.legs.length / 2));
  const lift = 0.5;
  const base = Math.min(Math.max(1, ask.high - 1.2), 4.2);
  const top = lift + base;
  const xOf = (i: number): number => ask.cx + (i - (n - 1) / 2) * PITCH;
  kit.box('satin', C.switchRed, ask.long, base, ask.wide, ask.cx, lift + base / 2, ask.cz);
  for (let i = 0; i < n; i++) kit.box('matte', C.black, 1.35, 0.1, ask.wide * 0.4, xOf(i), top + 0.05, ask.cz);
  for (const leg of ask.legs) kit.blade(leg.x, leg.z, lift + 1, 0.5, 0.25);
  kit.print('ON', 3.4, ask.wide * 0.16, ask.cx - ask.long / 2 + 2.1, top + 0.02, ask.cz - ask.wide * 0.37, { ink: C.silk, size: 0.9 });
  kit.paint(ask.long, ask.wide * 0.18, ask.cx, top + 0.02, ask.cz + ask.wide * 0.37, (ctx, wide, high) => {
    ctx.fillStyle = css(C.silk);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${high * 0.9}px sans-serif`;
    for (let i = 0; i < n; i++) ctx.fillText(String(i + 1), ((xOf(i) - ask.cx + ask.long / 2) / ask.long) * wide, high / 2);
  });
  const levers = kit.own(new InstancedMesh(unitBox(), kit.own(new MeshStandardMaterial({ color: C.lever, roughness: 0.5 })), n));
  kit.moving(levers);
  const show = (of: Ask): void => {
    for (let i = 0; i < n; i++) {
      const on = of.flag(flags[i] ?? '', false);
      place.makeScale(1.1, 1, ask.wide * 0.16).setPosition(xOf(i), top + 0.5, ask.cz + (on ? -1 : 1) * ask.wide * 0.11);
      levers.setMatrixAt(i, place);
    }
    levers.instanceMatrix.needsUpdate = true;
  };
  show(ask);
  return { looks: flags, change: (next) => (show(next), true) };
};

/** A trimmer with a knob: it turns over 270 degrees with `position`, clockwise as on the real part. */
const potentiometer: Maker = (kit, ask) => {
  const key = ask.def.controls ?? 'position';
  const lift = 0.4;
  const base = Math.min(4.8, ask.high * 0.7);
  const rise = Math.max(1, ask.high - base);
  const top = lift + base;
  // A tall one has a shaft to hold; a flat one a dial for a screwdriver.
  const r = rise > 4 ? 3 : Math.min(ask.long, ask.wide) * 0.36;
  kit.box('satin', C.potBlue, ask.long, base, ask.wide, ask.cx, lift + base / 2, ask.cz);
  kit.box('metal', C.steel, ask.long * 0.92, 0.3, ask.wide * 0.92, ask.cx, lift - 0.05, ask.cz);
  kit.rod('satin', C.white, r * 1.14, 0.3, ask.cx, top + 0.15, ask.cz);
  for (const leg of ask.legs) kit.blade(leg.x, leg.z, lift + 0.5, 0.6, 0.3);
  const knob = kit.frame(ask.cx, top, ask.cz);
  knob.piece('satin', C.knob, unitRod(), 0, rise / 2, 0).scale.set(r, rise, r);
  knob.piece('satin', C.charcoal, unitBox(), 0, rise + 0.1, -r * 0.45).scale.set(0.9, 0.25, r * 1.05);
  const show = (of: Ask): void => void (knob.group.rotation.y = (0.5 - Math.min(100, Math.max(0, of.number(key, 50))) / 100) * 270 * RAD);
  show(ask);
  return { looks: [key], change: (next) => (show(next), true) };
};

/** A thumb joystick on its small board (KY-023): two knobs under one cap, and a button. */
const joystick: Maker = (kit, ask) => {
  const [w, d] = [ask.long, ask.wide];
  const pcb = 2.6;
  const ux = w * 0.12;
  const capY = Math.max(pcb + 14, ask.high - 3.5);
  kit.box('matte', C.pcbBlack, w, 1.6, d, 0, pcb - 0.8, 0);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      kit.rod('metal', C.tin, 2.2, 0.05, sx * (w / 2 - 3), pcb + 0.03, sz * (d / 2 - 3));
      kit.rod('matte', C.black, 1.4, 0.06, sx * (w / 2 - 3), pcb + 0.05, sz * (d / 2 - 3));
    }
  kit.box('metal', C.steel, 16, 9, 16, ux, pcb + 4.5, 0);
  kit.box('satin', C.epoxy, 4.5, 8, 10, ux - 10.2, pcb + 4, 0);
  kit.box('satin', C.epoxy, 10, 8, 4.5, ux, pcb + 4, -10.2);
  kit.ball('satin', C.charcoal, 6.5, ux, pcb + 9, 0, [1, 0.5, 1]);
  kit.rod('satin', C.black, 2.4, capY - pcb - 9, ux, (capY + pcb + 9) / 2, 0);
  kit.ball('satin', C.black, Math.min(w, d) * 0.37, ux, capY, 0, [1, 0.36, 1]);
  kit.rod('matte', C.charcoal, Math.min(w, d) * 0.2, 0.3, ux, capY + Math.min(w, d) * 0.37 * 0.36 - 0.1, 0);
  const ids = ask.def.pins.map((p) => p.id);
  header(kit, ids, -w / 2 + 1.6, pcb, 0, 'left');
  kit.paint(7, ids.length * PITCH, -w / 2 + 6.8, pcb + 0.02, 0, (ctx, wide, high) => {
    ctx.fillStyle = css(C.silk);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${(high / ids.length) * 0.62}px sans-serif`;
    ask.def.pins.forEach((p, i) => ctx.fillText(p.name.toUpperCase(), wide * 0.04, ((i + 0.5) * high) / ids.length, wide * 0.92));
  });
  return { looks: [] };
};

const KEYS_4 = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'];
const KEYS_3 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

/** A membrane keypad: four rows of keys, and a flat tail with one socket for each row and column. */
const keypad: Maker = (kit, ask) => {
  const ids = ask.def.pins.map((p) => p.id);
  const cols = ids.length === 7 ? 3 : 4;
  const keys = cols === 3 ? KEYS_3 : KEYS_4;
  const [w, d] = [ask.long, ask.wide];
  const thick = Math.max(0.8, ask.high);
  const cell = Math.min(w / (cols + 0.5), d / 4.6);
  const xOf = (i: number): number => ((i % cols) - (cols - 1) / 2) * cell;
  const zOf = (i: number): number => (Math.floor(i / cols) - 1.5) * cell + d * 0.03;
  kit.box('satin', C.black, w, thick, d, 0, thick / 2, 0);
  keys.forEach((key, i) => kit.box('satin', /\d/.test(key) ? C.switchBlue : C.switchRed, cell * 0.8, 0.35, cell * 0.8, xOf(i), thick + 0.17, zOf(i)));
  kit.paint(w, d, 0, thick + 0.37, 0, (ctx, wide, high) => {
    const dot = wide / w;
    ctx.fillStyle = css(C.silk);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${cell * 0.42 * dot}px sans-serif`;
    keys.forEach((key, i) => ctx.fillText(key, (xOf(i) + w / 2) * dot, (zOf(i) + d / 2) * dot + (key === '*' ? cell * 0.08 * dot : 0)));
    ctx.strokeStyle = css(C.grey);
    ctx.lineWidth = 0.4 * dot;
    ctx.strokeRect(1.5 * dot, 1.5 * dot, wide - 3 * dot, high - 3 * dot);
  });
  const tail = ids.length * PITCH;
  kit.box('satin', C.white, tail, 0.3, 12, 0, 0.15, d / 2 + 6);
  kit.box('satin', C.black, tail + 0.6, 2.6, 8, 0, 1.3, d / 2 + 16);
  ids.forEach((id, i) => {
    const x = (i - (ids.length - 1) / 2) * PITCH;
    kit.box('matte', C.grey, 0.35, 0.05, 12, x, 0.32, d / 2 + 6);
    kit.pin(id, x, 1.3, d / 2 + 20);
  });
  return { looks: [] };
};

/** A relay: the blue cube, alone or on its small board with screw terminals for what it switches. */
const relay: Maker = (kit, ask) => {
  const cube = (x: number, y: number, z: number, long: number, high: number, wide: number): void => {
    kit.box('satin', C.relayBlue, long, high, wide, x, y + high / 2, z);
    kit.print(ask.body.marking ?? ask.def.name, long * 0.9, wide * 0.5, x, y + high + 0.02, z, { ink: C.silk, size: 0.3 });
  };
  const beside = ask.body.mounts === 'beside';
  if (!beside || ask.long <= 30) {
    const lift = beside ? 0 : 0.5;
    cube(ask.cx, lift, ask.cz, ask.long, ask.high - lift, ask.wide);
    if (!beside) for (const leg of ask.legs) kit.blade(leg.x, leg.z, lift + 0.3, 0.8, 0.3);
    return { looks: [] };
  }
  const [w, d] = [ask.long, ask.wide];
  const pcb = 2.6;
  const ids = ask.def.pins.map((p) => p.id);
  const switched = ids.filter((id) => /^(no|nc|com)/.test(id));
  const ends = switched.length ? switched : ids.slice(-3);
  const coil = ids.filter((id) => !ends.includes(id));
  kit.box('matte', C.pcbRed, w, 1.6, d, 0, pcb - 0.8, 0);
  cube(w * 0.03, pcb, 0, 19, Math.min(15.3, ask.high - pcb), Math.min(15.5, d - 4));
  // The screw terminals, their mouths to the right.
  const tx = w / 2 - 4.2;
  const step = 5.08;
  kit.box('satin', C.switchBlue, 7.6, 10, ends.length * step, tx, pcb + 5, 0);
  ends.forEach((id, i) => {
    const z = (i - (ends.length - 1) / 2) * step;
    kit.rod('metal', C.steel, 1.7, 0.4, tx - 0.6, pcb + 10.1, z);
    kit.box('matte', C.black, 2.4, 0.42, 0.5, tx - 0.6, pcb + 10.1, z);
    kit.box('matte', C.black, 0.2, 3.4, 3.4, tx + 3.75, pcb + 3, z);
    kit.pin(id, tx + 3.9, pcb + 3, z);
  });
  header(kit, coil, -w / 2 + 2, pcb, 0, 'left');
  kit.box('satin', C.epoxy, 3, 2.4, 4.5, -w / 2 + 9.5, pcb + 1.2, -d * 0.25);
  kit.box('gloss', C.ledRed, 1.6, 0.8, 0.9, -w / 2 + 9.5, pcb + 0.4, d * 0.28);
  kit.box('satin', C.black, 3.2, 0.6, 1.6, -w / 2 + 9.5, pcb + 0.3, d * 0.08);
  return { looks: [] };
};

export const switches: Makers = {
  button,
  'push-switch': pushSwitch,
  'slide-switch': slideSwitch,
  'dip-switch': dipSwitch,
  potentiometer,
  joystick,
  keypad,
  relay,
};

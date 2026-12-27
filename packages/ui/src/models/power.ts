// Where the power comes from and what measures it: batteries, a meter and a signal generator. They lie beside the breadboard.
import { C, css } from './colours.ts';
import { UPRIGHT, type Maker, type Makers } from './kit.ts';


/** A 9 V block lying on its side, its two snaps to the right: the small round one is plus. */
const battery9v: Maker = (kit, ask) => {
  const [l, w, h] = [ask.long, ask.wide, ask.high];
  const label = l * 0.42;
  kit.box('satin', C.batteryBlack, l - label, h, w, -label / 2, h / 2, 0);
  kit.box('satin', C.batteryCopper, label, h, w, (l - label) / 2, h / 2, 0);
  for (const end of [-1, 1]) kit.box('metal', C.steel, 0.7, h + 0.25, w + 0.25, end * (l / 2 - 0.35), h / 2, 0);
  kit.box('satin', C.charcoal, 0.3, h * 0.86, w * 0.9, l / 2 + 0.1, h / 2, 0);
  const apart = Math.min(12.7, w * 0.48) / 2;
  kit.rod('metal', C.tin, 2.9, 2.6, l / 2 + 1.4, h / 2, -apart, { along: 'x' });
  kit.rod('metal', C.tin, 3.3, 0.5, l / 2 + 2.5, h / 2, -apart, { along: 'x' });
  kit.rod('metal', C.tin, 4.1, 2.6, l / 2 + 1.4, h / 2, apart, { along: 'x', sides: 6 });
  kit.rod('matte', C.black, 2.6, 0.2, l / 2 + 2.65, h / 2, apart, { along: 'x' });
  kit.pin('plus', l / 2 + 2.8, h / 2, -apart);
  kit.pin('minus', l / 2 + 2.8, h / 2, apart);
  kit.print(ask.body.marking ?? '9 V', (l - label) * 0.8, w * 0.5, -label / 2, h + 0.02, 0, { ink: C.silk, size: 0.7 });
  kit.print('+', label * 0.5, w * 0.3, (l - label) / 2, h + 0.02, -apart, { ink: C.batteryBlack, size: 0.95 });
  kit.print('−', label * 0.5, w * 0.3, (l - label) / 2, h + 0.02, apart, { ink: C.batteryBlack, size: 0.95 });
  return { looks: [] };
};

/** A holder with one to four AA cells, head to tail, and a red and a black wire. */
const batteryAa: Maker = (kit, ask) => {
  const asked = Number(ask.value('cells') ?? ask.body.marking);
  const n = Math.min(4, Math.max(1, Math.round(asked) || 2));
  const slot = 15.6;
  const [l, w, h] = [ask.long, n * slot + 1.2, ask.high];
  const cell = l - 9;
  const r = Math.min(7.1, h * 0.45);
  kit.box('satin', C.batteryBlack, l, 1.4, w, 0, 0.7, 0);
  for (const end of [-1, 1]) {
    kit.box('satin', C.batteryBlack, 1.6, h * 0.85, w, end * (l / 2 - 0.8), h * 0.425, 0);
    kit.box('satin', C.batteryBlack, l, h * 0.45, 1, 0, h * 0.225, end * (w / 2 - 0.5));
  }
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * slot;
    const way = i % 2 ? -1 : 1;
    const y = 1.4 + r;
    if (i) kit.box('satin', C.batteryBlack, l - 3.2, h * 0.4, 0.8, 0, h * 0.2, z - slot / 2);
    kit.rod('gloss', C.batteryGreen, r, cell - 1.2, 0, y, z, { along: 'x' });
    kit.rod('gloss', C.batteryCopper, r + 0.03, cell * 0.16, way * cell * 0.36, y, z, { along: 'x' });
    kit.rod('metal', C.tin, r * 0.9, 0.6, way * (cell / 2 - 0.5), y, z, { along: 'x' });
    kit.rod('metal', C.tin, 2.6, 1.3, way * (cell / 2 + 0.3), y, z, { along: 'x' });
    kit.rod('metal', C.tin, r * 0.8, 0.5, -way * (cell / 2 - 0.4), y, z, { along: 'x' });
    kit.rod('metal', C.steel, 2.6, 3, -way * (cell / 2 + 1.3), y, z, { along: 'x', top: way > 0 ? 3.4 : 1.4 });
  }
  const lead = (id: string, colour: number, z: number): void => {
    kit.wire('satin', colour, [[l / 2 - 0.4, h * 0.3, z], [l / 2 + 2.5, 1.2, z], [l / 2 + 5, 0.7, z], [l / 2 + 7.5, 0.7, z]], 0.7);
    kit.rod('metal', C.tin, 0.35, 2.4, l / 2 + 8.5, 0.7, z, { along: 'x' });
    kit.pin(id, l / 2 + 9.5, 0.7, z);
  };
  lead('plus', C.wireRed, -3);
  lead('minus', C.wireBlack, 3);
  return { looks: ['cells'] };
};

/** A small meter lying on its back: a grey glass for the reading and a red and a black socket. */
const meter: Maker = (kit, ask) => {
  const [w, d, h] = [ask.long, ask.wide, ask.high];
  kit.box('satin', C.meterCase, w, h * 0.86, d, 0, h * 0.43, 0);
  kit.box('satin', C.charcoal, w * 0.9, h * 0.14, d * 0.86, 0, h * 0.93, 0);
  kit.box('gloss', C.meterGlass, w * 0.52, 0.3, d * 0.4, -w * 0.13, h + 0.1, -d * 0.14);
  // The dark shapes of segments that are off, as on a real glass: the reading itself is shown by the window.
  kit.print('8.8.8', w * 0.48, d * 0.36, -w * 0.13, h + 0.27, -d * 0.14, { ink: C.meterGhost, size: 0.85 });
  kit.print(ask.body.marking ?? '', w * 0.2, d * 0.4, w * 0.3, h + 0.02, -d * 0.14, { ink: C.silk, size: 0.75 });
  const socket = (id: string, colour: number, x: number): void => {
    kit.rod('satin', colour, Math.min(3, d * 0.09), 1.2, x, h + 0.6, d * 0.26);
    kit.rod('matte', C.black, Math.min(1.6, d * 0.05), 1.25, x, h + 0.6, d * 0.26);
    kit.pin(id, x, h + 1.2, d * 0.26);
  };
  socket('plus', C.buttonRed, w * 0.3);
  socket('minus', C.black, w * 0.12);
  kit.print('+', w * 0.1, d * 0.14, w * 0.3, h + 0.02, d * 0.08, { ink: C.silk, size: 0.95 });
  kit.print('−', w * 0.1, d * 0.14, w * 0.12, h + 0.02, d * 0.08, { ink: C.silk, size: 0.95 });
  return { looks: [] };
};

/** A signal generator: a grey box whose front shows the wave, with a knob and its two outputs. */
const generator: Maker = (kit, ask) => {
  const [w, d, h] = [ask.long, ask.wide, ask.high];
  const feet = Math.min(1.5, h * 0.06);
  const cy = feet + (h - feet) / 2;
  const front = d / 2;
  const wave = ask.text('wave', 'sine');
  kit.box('satin', C.lightGrey, w, h - feet, d, 0, cy, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.rod('matte', C.black, 2, feet, sx * (w / 2 - 5), feet / 2, sz * (d / 2 - 5));
  kit.box('matte', C.charcoal, w * 0.95, (h - feet) * 0.84, 0.4, 0, cy, front + 0.2);
  const [sw, sh, sx] = [w * 0.34, (h - feet) * 0.5, -w * 0.25];
  kit.box('gloss', C.screenOff, sw, sh, 0.3, sx, cy, front + 0.5);
  kit.paint(
    sw,
    sh,
    sx,
    cy,
    front + 0.68,
    (ctx, wide, high) => {
      const [mid, tall, turns] = [high / 2, high * 0.3, 2];
      ctx.strokeStyle = css(C.oledOn);
      ctx.lineWidth = Math.max(2, high * 0.05);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let x = 0; x <= wide; x++) {
        const t = ((x / wide) * turns) % 1;
        const y = wave === 'square' ? (t < 0.5 ? -1 : 1) : wave === 'triangle' ? 1 - 4 * Math.abs(t - 0.5) : -Math.sin(t * 2 * Math.PI);
        if (x) ctx.lineTo(x, mid + y * tall);
        else ctx.moveTo(x, mid + y * tall);
      }
      ctx.stroke();
    },
    UPRIGHT,
  );
  const knob = Math.min((h - feet) * 0.2, w * 0.08);
  kit.rod('satin', C.black, knob, 4, w * 0.06, cy, front + 2.4, { along: 'z' });
  kit.box('satin', C.white, knob * 0.18, knob * 0.8, 0.2, w * 0.06, cy + knob * 0.5, front + 4.45);
  const post = (id: string, name: string, x: number, colour: number, finish: 'metal' | 'satin'): void => {
    const r = Math.min((h - feet) * 0.12, w * 0.045);
    kit.rod(finish, colour, r, 6, x, cy, front + 3.4, { along: 'z' });
    kit.rod('metal', C.steel, r * 1.35, 1.2, x, cy, front + 1, { along: 'z', sides: 6 });
    kit.rod('matte', C.black, r * 0.45, 0.2, x, cy, front + 6.42, { along: 'z' });
    kit.print(name, w * 0.12, (h - feet) * 0.16, x, cy - (h - feet) * 0.3, front + 0.42, { ink: C.silk, size: 0.8, turn: UPRIGHT });
    kit.pin(id, x, cy, front + 6.5);
  };
  post('out', 'OUT', w * 0.24, C.steel, 'metal');
  post('gnd', 'GND', w * 0.38, C.black, 'satin');
  return { looks: ['wave'] };
};

export const power: Makers = { 'battery-9v': battery9v, 'battery-aa': batteryAa, meter, generator };

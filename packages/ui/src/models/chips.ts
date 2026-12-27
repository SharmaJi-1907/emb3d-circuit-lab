// Chips in a plastic body with two rows of legs (DIP), standing over the gap of a breadboard.
import { CylinderGeometry, ExtrudeGeometry, Shape } from 'three';
import { C } from './colours.ts';
import type { Makers } from './kit.ts';

/** How far the body stands over the board, and how thick a leg's metal is. */
const SEAT = 0.9;
const SHEET = 0.28;

export const chips: Makers = {
  /** Pin 1 is at the near left, beside the dot; the notch is at the left end. */
  dip(kit, ask) {
    const zs = ask.legs.map((leg) => leg.z);
    const [near, far] = [Math.max(...zs, 0), Math.min(...zs, 0)];
    const [long, wide] = [ask.long, Math.min(ask.wide, near - far - 0.6)];
    const tall = Math.max(1.5, ask.high - SEAT);
    const top = SEAT + tall;
    const bevel = 0.25;
    const side = new Shape();
    side.moveTo(-long / 2 + bevel, 0);
    side.lineTo(long / 2 - bevel, 0);
    side.lineTo(long / 2 - bevel, tall - 2 * bevel);
    side.lineTo(-long / 2 + bevel, tall - 2 * bevel);
    side.closePath();
    const body = new ExtrudeGeometry(side, { depth: wide - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    kit.shape('matte', C.dip, body, ask.cx, SEAT + bevel, ask.cz - wide / 2 + bevel);

    const shoulder = SEAT + tall * 0.45;
    for (const leg of ask.legs) {
      const out = leg.z > ask.cz ? 1 : -1;
      const reach = Math.abs(leg.z - ask.cz) - wide / 2;
      kit.box('metal', C.tin, 1.4, SHEET, reach + SHEET, leg.x, shoulder, leg.z - (out * (reach - SHEET)) / 2);
      kit.box('metal', C.tin, 1.4, shoulder - 0.3, SHEET, leg.x, (shoulder + 0.3) / 2, leg.z);
      kit.blade(leg.x, leg.z, 0.4, 0.5, SHEET);
    }

    const left = ask.cx - long / 2;
    // The notch: half a circle cut into the end.
    kit.shape('matte', C.epoxyDark, new CylinderGeometry(Math.min(1, wide * 0.15), Math.min(1, wide * 0.15), 0.1, 16, 1, false, 0, Math.PI), left + 0.02, top - 0.03, ask.cz);
    kit.rod('matte', C.epoxyDark, 0.45, 0.06, left + 1.5, top - 0.02, ask.cz + wide / 2 - 1.3, { sides: 16 });
    if (ask.body.marking) kit.print(ask.body.marking, long - 3.6, Math.min(wide * 0.5, (long - 3.6) * 0.3), ask.cx + 0.7, top + 0.02, ask.cz, { size: 0.6, ink: C.laser, bold: false });
    return { looks: [] };
  },
};

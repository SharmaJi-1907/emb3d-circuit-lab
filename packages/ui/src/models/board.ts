// A controller board on the bench, built from its data by the same code as the Boards screen.
import { boardOf, notesOf } from '@anu/boards';
import { Box3 } from 'three';
import { COLOUR_NAMES, makeLook, readPalette, type Look, type Palette } from '../boards/look.ts';
import { buildBoard } from '../boards/model.ts';
import { toWorld } from '../boards/shape.ts';
import { C } from './colours.ts';
import { PAINTS, type Maker } from './kit.ts';

/** The plastic of a pin strip, between a board and the breadboard it is pushed into. */
const STRIP_HIGH = 2.5;
let look: Look | null = null;

/** The colours of the theme in use. Where there is no page (in the tests) everything is grey. */
function lookNow(): Look {
  if (look) return look;
  const palette = PAINTS ? readPalette(document.documentElement) : (Object.fromEntries(COLOUR_NAMES.map((name) => [name, '#808080'])) as Palette);
  // The style sheet may not be there (a page of its own): then nothing can be painted in its colours.
  const known = palette.maskTeal !== '';
  return (look = makeLook(known ? palette : (Object.fromEntries(COLOUR_NAMES.map((name) => [name, '#808080'])) as Palette), PAINTS && known, false));
}

export function freeBoards(): void {
  look?.dispose();
  look = null;
}

export const board: Maker = (kit, ask) => {
  const data = ask.def.board ? boardOf(ask.def.board) : undefined;
  if (!data) {
    kit.box('satin', C.pcbGreen, ask.long, 1.6, ask.wide, 0, 0.8, 0);
    return;
  }
  const model = kit.own(buildBoard(data, lookNow(), notesOf(data.id).colour ?? 'green'));
  const inBoard = ask.body.mounts !== 'beside' && ask.legs.length > 1;
  const place = (id: string | undefined): readonly [number, number, number] | undefined => {
    const shape = model.shapes.find((s) => s.pin.id === id);
    return shape && toWorld(data, shape.pin.x, shape.pin.y, shape.top);
  };
  // The data of a board has it as its maker draws it; the part may lie the other way (a Nano along the breadboard).
  // In a breadboard its legs say which way; beside it, its size does.
  const [first, last] = [place(ask.legs[0]?.pin), place(ask.legs[ask.legs.length - 1]?.pin)];
  const [a, b] = [ask.legs[0], ask.legs[ask.legs.length - 1]];
  // Turned to lie the other way, the top of the maker's drawing (where the USB socket of an Uno is) goes to the left: then what is printed on it reads.
  let quarters = !inBoard && ask.long < ask.wide !== data.size[0] < data.size[1] ? 1 : 0;
  if (inBoard && first && last && a && b) {
    const want = Math.atan2(-(b.z - a.z), b.x - a.x);
    const have = Math.atan2(-(last[2] - first[2]), last[0] - first[0]);
    quarters = ((Math.round((want - have) / (Math.PI / 2)) % 4) + 4) % 4;
  }
  const [cos, sin] = [Math.round(Math.cos((quarters * Math.PI) / 2)), Math.round(Math.sin((quarters * Math.PI) / 2))];
  const turned = (at: readonly [number, number, number]): readonly [number, number, number] => [at[0] * cos + at[2] * sin, at[1], at[2] * cos - at[0] * sin];
  // In the breadboard it sits on the plastic of its pin strips, with its first leg at the origin. Beside it, it stands on whatever is lowest under it: its pins or its solder joints.
  const lift = inBoard ? data.size[2] + STRIP_HIGH : -new Box3().setFromObject(model.group).min.y;
  const [dx, , dz] = inBoard && first ? turned(first) : [0, 0, 0];
  model.group.position.set(-dx, lift, -dz);
  model.group.rotation.y = (quarters * Math.PI) / 2;
  kit.moving(model.group);
  for (const { pin, top } of model.shapes) {
    const [x, y, z] = turned(toWorld(data, pin.x, pin.y, top));
    // A wire meets a board in a breadboard at the hole of its leg, and else at the top of the pin.
    if (inBoard && ask.legs.some((leg) => leg.pin === pin.id)) kit.pin(pin.id, x - dx, 0, z - dz);
    else kit.pin(pin.id, x - dx, y + lift, z - dz);
  }
  // `glow` is the built-in light. The power light is on while the bench says the power is on, and dark otherwise.
  let glow = 0;
  let on = false;
  return {
    looks: [],
    live(state) {
      const powered = state.on === true;
      if (Math.abs(state.glow - glow) < 0.004 && powered === on) return false;
      glow = state.glow;
      on = powered;
      for (const light of model.lights) light.level = light.from === 'power' ? (on ? 1 : 0) : glow;
      return true;
    },
  };
};

// The boards of the Library without a browser: which pins the table lists, where the camera stands, what the model is made of
// and what the pointer finds. The model is checked by its data (where its pieces are), never by its picture.
import { BOARDS, boardOf, notesOf } from '@anu/boards';
import type { BoardDef } from '@anu/contract';
import { Box3, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { COLOUR_NAMES, makeLook, type Palette } from '../src/boards/look.ts';
import { buildBoard } from '../src/boards/model.ts';
import { between, eyeOf, fitDistance, moved, rightOf, sameView, turned, upOf, viewOf, zoomed, type Vec3 } from '../src/boards/orbit.ts';
import { filterCounts, FILTERS, findPins, limitsOf, pinLine, stepPin } from '../src/boards/pins.ts';
import { boundsOf, footprint, freeSpot, headerPins, hit, labelBox, labelSpots, legsOf, lookOf, MIN_ROOM, mouthOf, PITCH, pinShapes, targetsOf, toWorld } from '../src/boards/shape.ts';

const [uno, nano, esp32] = [boardOf('uno')!, boardOf('nano')!, boardOf('esp32-devkit-v1')!];
const each = BOARDS.map((b) => [b.id, b] as const);
const pin = (board: BoardDef, id: string) => board.pins.find((p) => p.id === id)!;
const solid = (board: BoardDef, name: RegExp): number => board.solids.findIndex((s) => name.test(s.name ?? ''));
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Any colour will do where nothing is looked at. */
const palette = Object.fromEntries(COLOUR_NAMES.map((name) => [name, '#808080'])) as Palette;

describe('the table of pins', () => {
  it('counts the pins of each filter of the Uno', () => {
    expect(filterCounts(uno)).toEqual({ all: 32, power: 4, ground: 3, digital: 22, analog: 8, pwm: 6, i2c: 4, spi: 4 });
    expect(FILTERS.map((f) => f.name)).toEqual(['All', 'Power', 'Ground', 'Digital', 'Analog', 'PWM', 'I2C', 'SPI']);
  });

  it('lists a pin under everything it can do: A4 of the Uno is analog, digital and I2C', () => {
    for (const filter of ['analog', 'digital', 'i2c', 'all'] as const) expect(findPins(uno, '', filter).map((p) => p.id)).toContain('a4');
    for (const filter of ['pwm', 'spi', 'power', 'ground'] as const) expect(findPins(uno, '', filter).map((p) => p.id)).not.toContain('a4');
    expect(findPins(nano, '', 'digital').map((p) => p.id)).not.toContain('a6');
    expect(findPins(esp32, '', 'i2c').map((p) => p.name)).toEqual(['D22', 'D21']);
    expect(findPins(esp32, '', 'spi').map((p) => p.name).sort()).toEqual(['D18', 'D19', 'D23', 'D5']);
  });

  it('finds pins by name, by chip pin and by what they do, with every word typed', () => {
    expect(findPins(uno, 'pb5', 'all').map((p) => p.id)).toEqual(['d13']);
    expect(findPins(uno, 'sda', 'all').map((p) => p.id)).toEqual(['a4', 'sda']);
    expect(findPins(uno, 'pwm spi', 'all').map((p) => p.id)).toEqual(['d10', 'd11']);
    expect(findPins(uno, 'ground', 'power')).toEqual([]);
    expect(findPins(esp32, 'input only', 'all').map((p) => p.name)).toEqual(['VP', 'VN', 'D34', 'D35']);
    expect(findPins(uno, '   ', 'all').length).toBe(32);
  });

  it('says the limits in words, and never calls a usual value a limit', () => {
    expect(limitsOf(pin(uno, 'd13'))).toEqual({ volts: '5.5 V at most', amps: '20 mA at most' });
    expect(limitsOf(pin(uno, '3v3')).amps).toBe('50 mA at most');
    expect(limitsOf(pin(uno, 'gnd1')).volts).toBe('0 V: this is ground');
    expect(limitsOf(pin(nano, 'a6')).amps).toBe('None: it cannot drive anything');
    const usual = notesOf(esp32.id).usualAmps !== undefined;
    expect(usual).toBe(true);
    expect(limitsOf(pin(esp32, 'gpio23'), usual).amps).toBe('About 28 mA, no hard limit');
    expect(limitsOf(pin(esp32, 'vin'), usual)).toEqual({ volts: 'No limit is confirmed', amps: 'Not given for this pin' });
    expect(limitsOf(pin(esp32, 'gpio34'), usual).amps).toBe('None: it cannot drive anything');
  });

  it('says a pin in one line, with its warning', () => {
    expect(pinLine(pin(uno, 'd13'))).toBe('13: digital, chip pin PB5. SPI SCK, the L light on the board, PCINT5. Warning: Also works the L light on the board.');
    expect(pinLine(pin(uno, 'gnd1'))).toBe('GND: ground. ground.');
  });

  it('steps through the listed pins and goes round at the ends', () => {
    const list = findPins(uno, '', 'spi');
    expect(stepPin(list, null, false)?.id).toBe('d10');
    expect(stepPin(list, null, true)?.id).toBe('d13');
    expect(stepPin(list, 'd13', false)?.id).toBe('d10');
    expect(stepPin(list, 'd10', true)?.id).toBe('d13');
    expect(stepPin([], null, false)).toBeUndefined();
  });
});

describe('the camera', () => {
  const middle: Vec3 = [0, 2, 0];

  it('sees the board from above as the data has it: x to the right, y down', () => {
    const top = viewOf('top', middle, 40, 1.5);
    expect(eyeOf(top)[1]).toBeGreaterThan(40);
    expect(rightOf(top)).toEqual([1, 0, -0]);
    // The far edge of the board (y = 0, the world's -z) is up on the screen.
    expect(upOf(top)[2]).toBeCloseTo(-1, 9);
    const under = viewOf('under', middle, 40, 1.5);
    expect(eyeOf(under)[1]).toBeLessThan(-30);
  });

  it('has the front at the lower edge of the board and the side on its right', () => {
    expect(eyeOf(viewOf('front', middle, 40, 1))[2]).toBeGreaterThan(40);
    expect(eyeOf(viewOf('side', middle, 40, 1))[0]).toBeGreaterThan(40);
    for (const name of ['start', 'top', 'front', 'side', 'under'] as const) {
      const view = viewOf(name, middle, 40, 1);
      const look: Vec3 = [middle[0] - eyeOf(view)[0], middle[1] - eyeOf(view)[1], middle[2] - eyeOf(view)[2]];
      // Up, right and the line of sight are square to one another, from every side.
      expect(dot(upOf(view), rightOf(view))).toBeCloseTo(0, 9);
      expect(dot(upOf(view), look)).toBeCloseTo(0, 6);
      expect(dot(rightOf(view), look)).toBeCloseTo(0, 6);
      expect(Math.hypot(...upOf(view))).toBeCloseTo(1, 9);
    }
  });

  it('stands further away in a narrow picture, so the board still fits', () => {
    expect(fitDistance(40, 0.5)).toBeGreaterThan(fitDistance(40, 1));
    expect(fitDistance(40, 2)).toBe(fitDistance(40, 1));
  });

  it('turns no further than straight above and straight below, and zooms within limits', () => {
    const start = viewOf('start', middle, 40, 1);
    expect(turned(start, 0, -10).tilt).toBe(0);
    expect(turned(start, 0, 10).tilt).toBe(Math.PI);
    expect(turned(start, 1, 0).around).toBeCloseTo(start.around + 1, 9);
    expect(zoomed(start, 1e6, 40).distance).toBe(10);
    expect(zoomed(start, 1e-6, 40).distance).toBe(480);
    expect(zoomed(start, 2, 40).distance).toBeCloseTo(start.distance / 2, 9);
  });

  it('moves the point looked at along the screen, and never loses the board', () => {
    const top = viewOf('top', [0, 0, 0], 40, 1);
    expect(moved(top, 5, 0, 40).target[0]).toBeCloseTo(5, 9);
    // Up on the screen is the far edge of the board.
    expect(moved(top, 0, 5, 40).target[2]).toBeCloseTo(-5, 9);
    expect(Math.hypot(...moved(top, 1000, 0, 40).target)).toBeCloseTo(40, 9);
  });

  it('glides from one view to another the short way round', () => {
    const [a, b] = [viewOf('front', middle, 40, 1), { ...viewOf('front', middle, 40, 1), around: 1.9 * Math.PI }];
    expect(sameView(between(a, b, 0), a)).toBe(true);
    expect(sameView(between(a, b, 1), b)).toBe(true);
    // A tenth of a turn back, not nine tenths forward.
    expect(between(a, b, 0.5).around).toBeCloseTo(-0.05 * Math.PI, 9);
  });
});

describe('what a board is made of', () => {
  it('has holes in headers on the Uno and metal pins under the Nano and the ESP32', () => {
    expect(new Set(pinShapes(uno).map((s) => s.style))).toEqual(new Set(['socket']));
    for (const shape of pinShapes(uno)) expect(shape.top).toBe(8.5);
    for (const board of [nano, esp32]) {
      for (const shape of pinShapes(board)) {
        expect(shape.style).toBe('strip');
        const strip = board.solids[shape.holder!]!;
        // The metal goes through the board and out under the plastic.
        expect(shape.top).toBeGreaterThan(0);
        expect(shape.bottom).toBeLessThan(strip.z!);
      }
    }
  });

  it('has bare upright pins where the plastic round them is low, and holes where it is high', () => {
    const nucleo = boardOf('nucleo-f401re')!;
    const styles = (name: RegExp): string[] => {
      const at = solid(nucleo, name);
      return [lookOf(nucleo, at), ...new Set(pinShapes(nucleo).filter((s) => s.holder === at).map((s) => `${s.style} ${s.top.toFixed(2)}`))];
    };
    expect(styles(/^CN6: Arduino header/)).toEqual(['socket', 'socket 8.50']);
    expect(styles(/^CN7: ST morpho header/)).toEqual(['post', 'post 8.54']);
  });

  it('draws each part of the Uno as what it is, from its place and its size alone', () => {
    const look = (name: RegExp): string => lookOf(uno, solid(uno, name));
    expect(look(/^USB socket/)).toBe('plug');
    expect(look(/^Power jack/)).toBe('plug');
    expect(look(/^Socket of the chip/)).toBe('seat');
    expect(look(/^ATmega328P/)).toBe('chip');
    expect(look(/^Header: pins 0 to 7/)).toBe('socket');
    expect(look(/^ICSP header of the chip/)).toBe('header');
    expect(look(/^Reset button/)).toBe('button');
    expect(look(/^Capacitor/)).toBe('can');
    expect(look(/^16 MHz crystal/)).toBe('plain');
    expect(look(/^L light/)).toBe('light');
    expect(look(/^TX light/)).toBe('light');
    expect(mouthOf(uno, uno.solids[solid(uno, /^USB socket/)]!)).toBe('top');
    expect(mouthOf(uno, uno.solids[solid(uno, /^ATmega328P/)]!)).toBeNull();
  });

  it('does the same for the Nano and the ESP32', () => {
    expect(lookOf(nano, solid(nano, /^Pin strip: D13/))).toBe('strip');
    expect(lookOf(nano, solid(nano, /^ICSP header/))).toBe('header');
    expect(lookOf(nano, solid(nano, /^Reset button/))).toBe('button');
    expect(lookOf(nano, solid(nano, /^FT232RL/))).toBe('chip');
    expect(mouthOf(nano, nano.solids[solid(nano, /^USB socket/)]!)).toBe('top');
    expect(lookOf(esp32, solid(esp32, /^ESP32-WROOM-32 module/))).toBe('seat');
    expect(lookOf(esp32, solid(esp32, /^Metal cover/))).toBe('plain');
    expect(lookOf(esp32, solid(esp32, /^EN button/))).toBe('button');
    expect(lookOf(esp32, solid(esp32, /^CP2102/))).toBe('chip');
    expect(mouthOf(esp32, esp32.solids[solid(esp32, /^USB socket/)]!)).toBe('bottom');
  });

  it('gives the chip of the Uno its 28 legs, 2.54 mm apart, and the ICSP headers 6 pins each', () => {
    const legs = legsOf(uno.solids[solid(uno, /^ATmega328P/)]!);
    expect(legs.length).toBe(28);
    const left = legs.filter((l) => l.out[0] === -1).map((l) => l.y);
    expect(left.length).toBe(14);
    left.forEach((y, i) => i && expect(y - left[i - 1]!).toBeCloseTo(PITCH, 9));
    // A small flat chip has legs on four sides, a long one on two.
    expect(new Set(legsOf(uno.solids[solid(uno, /^ATmega16U2/)]!).map((l) => l.out.join())).size).toBe(4);
    expect(new Set(legsOf(nano.solids[solid(nano, /^FT232RL/)]!).map((l) => l.out.join())).size).toBe(2);
    for (const board of [uno, nano]) for (const s of board.solids.filter((x) => /^ICSP/.test(x.name ?? ''))) expect(headerPins(s).length).toBe(6);
  });

  it.each(each)('%s: prints the names of the pins on the board, clear of the parts', (_, board) => {
    const spots = labelSpots(board);
    expect(spots.length).toBe(board.pins.length);
    const printed = spots.filter((s) => s.room >= MIN_ROOM);
    // Most names have room. Those that have none are left out, as on the real board: the smallest boards are all chip.
    if ([uno, nano, esp32].includes(board)) expect(printed.length).toBeGreaterThan(board.pins.length * 0.8);
    for (const spot of printed) {
      const at = pin(board, spot.pin);
      // Three pins side by side at an end of the board, as on the Pico, have their names above or below them.
      const beside = (dx: number, dy: number): boolean => board.pins.some((p) => Math.abs(Math.abs(p.x - at.x) - dx) < 0.06 && Math.abs(Math.abs(p.y - at.y) - dy) < 0.06);
      const across = !beside(0, PITCH) && beside(PITCH, 0);
      if (across) expect(spot.runs).toBe(at.y < board.size[1] / 2 ? 'down' : 'up');
      else expect(spot.runs).toBe(at.x < board.size[0] / 2 ? 'right' : 'left');
      const [l, t, r, b] = labelBox(spot);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(board.size[0]);
      const holder = pinShapes(board).find((s) => s.pin.id === spot.pin)!.holder;
      board.solids.forEach((s, i) => {
        if ((s.z ?? 0) < 0 || i === holder) return;
        const [sl, st, sr, sb] = footprint(s);
        const overlaps = l < sr - 0.01 && r > sl + 0.01 && t + 0.5 < sb && b - 0.5 > st;
        expect(overlaps, `${spot.text} runs into ${s.name}`).toBe(false);
      });
    }
  });

  it.each(each)('%s: prints its own name where nothing else is', (_, board) => {
    const free = freeSpot(board);
    // A board no larger than a stamp has no room for its name, and none is printed.
    if (![uno, nano, esp32].includes(board) && !free) return;
    expect(free).not.toBeNull();
    const [l, t, r, b] = free!;
    expect(Math.min(r - l, b - t)).toBeGreaterThanOrEqual(2.5);
    for (const s of board.solids.filter((x) => (x.z ?? 0) >= 0)) {
      const [sl, st, sr, sb] = footprint(s);
      expect(l < sr && r > sl && t < sb && b > st, `the name lies under ${s.name}`).toBe(false);
    }
    for (const p of board.pins) expect(p.x > l && p.x < r && p.y > t && p.y < b).toBe(false);
  });

  it.each(each)('%s: finds every pin from straight above, and its parts by their place', (_, board) => {
    const targets = targetsOf(board);
    for (const p of board.pins) {
      const [x, , z] = toWorld(board, p.x, p.y);
      expect(hit(targets, [x, 200, z], [0, -1, 0])?.pin, p.id).toBe(p.id);
    }
    board.solids.forEach((s, i) => {
      if (['socket', 'post', 'strip'].includes(lookOf(board, i)) || (s.z ?? 0) < 0) return;
      const covered = board.solids.some((o, j) => j !== i && (o.z ?? 0) > (s.z ?? 0) && footprint(o)[0] < s.at[0] && footprint(o)[2] > s.at[0] && footprint(o)[1] < s.at[1] && footprint(o)[3] > s.at[1]);
      if (covered) return;
      const [x, , z] = toWorld(board, s.at[0], s.at[1]);
      expect(hit(targets, [x, 200, z], [0, -1, 0])?.solid, s.name).toBe(i);
    });
    // Beside the board there is nothing, and on its bare top only the board.
    expect(hit(targets, [500, 200, 0], [0, -1, 0])).toBeUndefined();
    const spot = freeSpot(board);
    if (!spot) return;
    const [l, t, r, b] = spot;
    const [x, , z] = toWorld(board, (l + r) / 2, (t + b) / 2);
    const bare = hit(targets, [x, 200, z], [0, -1, 0]);
    expect(bare).toBeDefined();
    expect([bare?.pin, bare?.solid]).toEqual([undefined, undefined]);
  });

  it('tells the contacts of an edge connector apart, which stand closer than pins', () => {
    const at = [0, 1, 2, 3].map((i) => ({ id: `p${i}`, name: String(i), kind: 'digital' as const, functions: [], volts: null, amps: null, x: 10 + i * 1.27, y: 40 }));
    const edge: BoardDef = { ...uno, id: 'edge', pins: at, solids: [] };
    for (const p of at)
      for (const off of [-0.6, 0, 0.6]) {
        const [x, , z] = toWorld(edge, p.x + off, p.y);
        expect(hit(targetsOf(edge), [x, 200, z], [0, -1, 0])?.pin).toBe(p.id);
      }
  });

  it('finds the pins of the Nano from below too, but not those of the Uno, which do not come through', () => {
    const at = (board: BoardDef, id: string): Vec3 => {
      const [x, , z] = toWorld(board, pin(board, id).x, pin(board, id).y);
      return [x, -200, z];
    };
    expect(hit(targetsOf(nano), at(nano, 'd13'), [0, 1, 0])?.pin).toBe('d13');
    expect(hit(targetsOf(uno), at(uno, 'd13'), [0, 1, 0])?.pin).toBeUndefined();
  });
});

describe('the 3D model, by its data', () => {
  /** Where the pieces of one material are: the middle of each, in the world. */
  const middles = (group: { children: readonly object[] }, material: Material): Vector3[] => {
    const out: Vector3[] = [];
    for (const child of group.children) {
      if (!(child instanceof InstancedMesh) || child.material !== material) continue;
      for (let i = 0; i < child.count; i++) {
        const m = new Matrix4();
        child.getMatrixAt(i, m);
        out.push(new Vector3().setFromMatrixPosition(m));
      }
    }
    return out;
  };

  it.each(each)('%s: has metal exactly where every pin is, and is as large as its data says', (_, board) => {
    const look = makeLook(palette, false);
    const model = buildBoard(board, look, notesOf(board.id).colour);
    const gold = middles(model.group, look.material('gold'));
    for (const p of board.pins) {
      const [x, , z] = toWorld(board, p.x, p.y);
      // The two contacts of a socket lie on both sides of its middle; a pin of a strip stands on it.
      const near = gold.filter((g) => Math.abs(g.z - z) < 0.01 && Math.abs(g.x - x) < 0.5);
      expect(near.length, p.id).toBeGreaterThan(0);
      // Three.js keeps places as 32-bit numbers: at 25 mm they are right to a millionth of a millimetre, not better.
      expect(near.reduce((sum, g) => sum + g.x, 0) / near.length).toBeCloseTo(x, 5);
    }
    const box = new Box3().setFromObject(model.group);
    const { min, max } = boundsOf(board);
    for (const axis of [0, 1, 2] as const) {
      expect(box.min.getComponent(axis)).toBeGreaterThan(min[axis] - 0.6);
      expect(box.max.getComponent(axis)).toBeLessThan(max[axis] + 0.6);
    }
    // The board itself is as long, wide and thick as the data says.
    const body = new Box3().setFromObject(model.group.children[0]!);
    const size = body.getSize(new Vector3());
    expect([size.x, size.z, size.y].map((v) => Number(v.toFixed(3)))).toEqual([...board.size]);
    expect(body.max.y).toBeCloseTo(0, 9);
    model.dispose();
    look.dispose();
  });

  it.each(each)('%s: is drawn in a few goes, however many pieces it has', (_, board) => {
    const look = makeLook(palette, false);
    const model = buildBoard(board, look);
    expect(model.draws).toBeLessThan(30);
    expect(model.pieces).toBeGreaterThan(board.pins.length + board.solids.length);
    model.dispose();
    look.dispose();
  });

  it('has a light for every light of the data, dark until it is told otherwise', () => {
    const look = makeLook(palette, false);
    const model = buildBoard(uno, look);
    expect(model.lights.map((l) => l.from)).toEqual(['d13', 'power']);
    expect(model.lights.map((l) => l.level)).toEqual([0, 0]);
    const lens = (): number[] => model.group.children.flatMap((c) => ('material' in c && !Array.isArray(c.material) && 'emissiveIntensity' in (c.material as object) && !(c instanceof InstancedMesh) ? [(c as Mesh<BufferGeometry, Material & { emissiveIntensity: number }>).material.emissiveIntensity] : []));
    expect(lens()).toEqual([0, 0]);
    model.lights[0]!.level = 0.5;
    model.lights[1]!.level = 7;
    expect(model.lights.map((l) => l.level)).toEqual([0.5, 1]);
    // The lens lit half is half as bright as the one lit fully.
    expect(lens()).toEqual([1.5, 3]);
    model.dispose();
    look.dispose();
  });

  it('frees everything it made for a board, and keeps what all boards share', () => {
    const look = makeLook(palette, false);
    const shared = new Set<object>([look.box, look.rod, look.cone]);
    const model = buildBoard(nano, look);
    const freed = new Set<object>();
    const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
    for (const child of model.group.children as Mesh[]) {
      made.add(child.geometry);
      for (const m of [child.material].flat()) made.add(m);
      if (child instanceof InstancedMesh) made.add(child);
    }
    for (const thing of made) thing.addEventListener('dispose', () => freed.add(thing));
    const kept = new Set([...made].filter((thing) => shared.has(thing) || ['gold', 'tin', 'plastic', 'chip', 'metal', 'dark', 'edge', 'white', 'clear'].some((s) => look.material(s as 'gold') === thing)));
    model.dispose();
    expect(model.group.children.length).toBe(0);
    for (const thing of made) expect(freed.has(thing)).toBe(!kept.has(thing));
    look.dispose();
    for (const thing of kept) expect(freed.has(thing)).toBe(true);
  });

  it('draws metal as a shiny paint where there is no room for it to mirror, so that it is not black', () => {
    const [mirroring, plain] = [makeLook(palette, false), makeLook(palette, false, false)];
    for (const surface of ['metal', 'gold', 'copper', 'tin'] as const) {
      expect(mirroring.material(surface).metalness, surface).toBe(1);
      expect(plain.material(surface).metalness, surface).toBeLessThan(0.3);
      expect(plain.material(surface).color.getHex(), surface).toBe(mirroring.material(surface).color.getHex());
    }
    expect(plain.material('plastic').metalness).toBe(mirroring.material('plastic').metalness);
    mirroring.dispose();
    plain.dispose();
  });

  it('builds a board it has never seen, from data alone', () => {
    const made: BoardDef = {
      id: 'made-up',
      name: 'Made up',
      about: 'A board that does not exist.',
      build: 'none',
      virtual: 'information',
      size: [20, 30, 1.6],
      holes: [{ x: 3, y: 3, d: 2 }],
      pins: [0, 1, 2, 3].map((i) => ({ id: `p${i}`, name: `P${i}`, kind: 'digital' as const, functions: ['a pin'], volts: 3.3, amps: null, x: 5 + i * PITCH, y: 25 })),
      solids: [
        { at: [10, 12], height: 1, material: 'chip', box: [6, 6], text: 'CHIP', angle: 30 },
        { at: [10, 0.5], height: 3, material: 'metal', box: [8, 6] },
        { at: [16, 20], height: 0.8, material: 'white', box: [2, 1.2], light: { from: 'p0', colour: 'red' } },
        { at: [4, 20], height: 5, material: 'metal', round: 4 },
      ],
      facts: [],
      warnings: [],
      page: 'https://example.org/',
      sources: [],
    };
    expect(pinShapes(made).map((s) => s.style)).toEqual(['pad', 'pad', 'pad', 'pad']);
    // Pins in a row from left to right have their names above or below, not beside them.
    expect(labelSpots(made).map((s) => s.runs)).toEqual(['up', 'up', 'up', 'up']);
    expect([0, 1, 2, 3].map((i) => lookOf(made, i))).toEqual(['chip', 'plug', 'light', 'can']);
    const look = makeLook(palette, false);
    const model = buildBoard(made, look);
    expect(model.lights.map((l) => l.from)).toEqual(['p0']);
    expect(hit(model.targets, [...toWorld(made, 5, 25, 50)] as unknown as Vec3, [0, -1, 0])?.pin).toBe('p0');
    model.dispose();
    look.dispose();
  });
});

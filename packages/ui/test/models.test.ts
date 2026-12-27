// The 3D models of parts without a browser: every part gets one, with a place for every pin and the size its data says.
// A model is checked by its shapes (where they are, how many), never by its picture.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PartDef } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { Box3, Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { PICTURED } from '../dev/pictured.ts';
import { EXAMPLES } from '../dev/sheet-parts.ts';
import { footprint, freeModels, partModel, partPicture, PITCH, SHAPE_NAMES, type PartModel, type PartState } from '../src/models/index.ts';
import { capacitorCode, resistorBands } from '../src/models/passive.ts';

const REAL = PARTS.filter((p) => p.body);
const ALL: readonly PartDef[] = [...REAL, ...EXAMPLES];
const each = ALL.map((def, i) => [`${i < REAL.length ? '' : 'example '}${def.type}`, def] as const);
const IDLE: PartState = { glow: 0, shown: null, degrees: 0, pressed: false };
const example = (type: string): PartDef => EXAMPLES.find((p) => p.type === type)!;
const real = (type: string): PartDef => PARTS.find((p) => p.type === type)!;
const made = (def: PartDef, props = {}): PartModel => partModel(def, props)!;
const meshes = (of: Object3D): Mesh<BufferGeometry, Material>[] => {
  const found: Mesh<BufferGeometry, Material>[] = [];
  of.traverse((thing) => thing instanceof Mesh && found.push(thing as Mesh<BufferGeometry, Material>));
  return found;
};

afterAll(freeModels);

describe('every part with a body', () => {
  it('has examples of every shape, and every shape of the real parts has a maker', () => {
    const shown = new Set(ALL.map((p) => p.body!.shape));
    expect(SHAPE_NAMES.filter((name) => !shown.has(name))).toEqual([]);
    expect([...new Set(REAL.map((p) => p.body!.shape))].filter((name) => !SHAPE_NAMES.includes(name))).toEqual([]);
    expect(REAL.length).toBeGreaterThan(30);
  });

  it.each(each)('%s: a place for every pin, no number that is not one, and the size of its body', (_name, def) => {
    const model = made(def);
    const body = def.body!;
    for (const pin of def.pins) {
      const at = model.pins.get(pin.id);
      expect(at, `pin ${pin.id}`).toBeDefined();
      expect([at!.x, at!.y, at!.z].every(Number.isFinite), `pin ${pin.id}`).toBe(true);
    }
    for (const mesh of meshes(model.object)) {
      const places = mesh.geometry.getAttribute('position');
      expect(places.count).toBeGreaterThan(0);
      expect((places.array as Float32Array).every(Number.isFinite)).toBe(true);
    }
    model.live({ glow: 1, shown: null, degrees: 40, pressed: true });
    const box = new Box3().setFromObject(model.object);
    const size = box.getSize(new Vector3());
    const [long, wide, high] = body.size;
    // Legs and leads may reach past the body, so a model may be larger than `size`, but never much smaller or a different thing.
    const legs = body.mounts === 'beside' ? [0, 0] : [Math.max(0, ...body.legs.map((l) => l.col)) * PITCH, Math.max(0, ...body.legs.map((l) => l.row)) * PITCH];
    expect(size.x, 'along').toBeGreaterThan(long * 0.7);
    expect(size.x, 'along').toBeLessThan(Math.max(long, legs[0]!) * 1.3 + 25);
    expect(size.z, 'across').toBeGreaterThan(Math.min(wide, 1) * 0.7);
    expect(size.z, 'across').toBeLessThan(Math.max(wide, legs[1]!) * 1.3 + 25);
    expect(box.max.y, 'high').toBeGreaterThan(high * 0.6);
    // How high a controller board stands is in the data of the board, not of the part.
    if (body.shape !== 'board') expect(box.max.y, 'high').toBeLessThan(high * 1.35 + 2.5);
    // It stands on the table, or its legs go into the breadboard.
    // A small board lies on its solder joints, which are not drawn.
    if (body.mounts === 'beside') expect(Math.abs(box.min.y)).toBeLessThan(1.2);
    else if (body.shape !== 'board') expect(box.min.y).toBeCloseTo(-3, 1);
    model.dispose();
  });

  it.each(each)('%s: lies inside the room that `footprint` promises the bench', (_name, def) => {
    const room = footprint(def)!;
    const model = made(def);
    model.live({ glow: 1, shown: null, degrees: 135, pressed: true, on: true });
    const box = new Box3().setFromObject(model.object);
    expect(box.min.x).toBeGreaterThan(room.x[0] - 0.5);
    expect(box.max.x).toBeLessThan(room.x[1] + 0.5);
    expect(box.min.z).toBeGreaterThan(room.z[0] - 0.5);
    expect(box.max.z).toBeLessThan(room.z[1] + 0.5);
    expect(box.max.y).toBeLessThan(room.high + 0.5);
    // The room holds every leg, and is no bigger than the body, its legs and a lead or tail make it.
    if (def.body!.mounts !== 'beside') {
      for (const leg of def.body!.legs) {
        expect(leg.col * PITCH).toBeGreaterThan(room.x[0] - 0.5);
        expect(leg.col * PITCH).toBeLessThan(room.x[1] + 0.5);
        expect(-leg.row * PITCH).toBeGreaterThan(room.z[0] - 0.5);
        expect(-leg.row * PITCH).toBeLessThan(room.z[1] + 0.5);
      }
    }
    model.dispose();
  });

  it('gives a display its room in front of its pins, and a bigger battery holder more room', () => {
    for (const type of ['dht11', 'dht22']) {
      // Four legs, as the real sensor has, the first at the left: the data names only the three that are joined.
      const dht = footprint(real(type))!;
      expect(dht.x[0]).toBeLessThan(0);
      expect(dht.x[1]).toBeGreaterThan(3 * PITCH);
      expect(real(type).body!.legs.map((leg) => leg.col)).toEqual([0, 1, 3]);
    }
    const lcd = footprint(real('lcd-1602'))!;
    expect(lcd.z[1]).toBeGreaterThan(25);
    expect(lcd.z[0]).toBeGreaterThan(-6);
    const holder = PARTS.find((p) => p.body?.shape === 'battery-aa')!;
    expect(footprint(holder, { cells: '4' })!.z[1]).toBeGreaterThan(footprint(holder, { cells: '1' })!.z[1] + 10);
    expect(footprint(real('ground'))).toBeNull();
  });

  it.each(each)('%s: costs the graphics card only a few goes', (_name, def) => {
    const model = made(def);
    // Without a page nothing is printed, so these are the shapes alone. A board is counted by its own test.
    if (def.body!.shape !== 'board') expect(meshes(model.object).length).toBeLessThanOrEqual(8);
    model.dispose();
  });

  it('puts the legs where the breadboard has its holes', () => {
    const chip = made(example('74hc595'));
    expect(chip.pins.get('1')!.toArray()).toEqual([0, 0, 0]);
    expect(chip.pins.get('8')!.toArray()).toEqual([7 * PITCH, 0, 0]);
    expect(chip.pins.get('9')!.x).toBeCloseTo(7 * PITCH);
    expect(chip.pins.get('9')!.z).toBeCloseTo(-3 * PITCH);
    expect(chip.pins.get('16')!.z).toBeCloseTo(-3 * PITCH);
    expect(chip.pins.get('16')!.x).toBeCloseTo(0);
    chip.dispose();
  });

  it('gives a part without a body no model, and an unknown shape a box of its size', () => {
    expect(partModel(real('ground'), {})).toBeNull();
    const box = made(example('mystery'));
    const size = new Box3().setFromObject(box.object).getSize(new Vector3());
    expect(size.x).toBeCloseTo(10, 0);
    expect(size.z).toBeCloseTo(8, 0);
    box.dispose();
  });

  it('builds a controller board from its data, with every pin of the part', () => {
    const uno = real('arduino-uno');
    const model = made(uno);
    expect(uno.pins.length).toBeGreaterThan(25);
    for (const pin of uno.pins) expect(model.pins.has(pin.id), pin.id).toBe(true);
    // The pins are at the top of their sockets, above the table.
    expect(model.pins.get('d13')!.y).toBeGreaterThan(5);
    expect(model.live({ ...IDLE, glow: 1 })).toBe(true);
    expect(model.live({ ...IDLE, glow: 1 })).toBe(false);
    // The power light follows the bench's word that the power is on.
    expect(model.live({ ...IDLE, glow: 1, on: true })).toBe(true);
    model.dispose();
  });
});

describe('the values printed on parts', () => {
  it('gives a resistor the bands of its value and tolerance', () => {
    // Black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9, gold 10, silver 11.
    expect(resistorBands(220)).toEqual([2, 2, 1, 10]);
    expect(resistorBands(4700)).toEqual([4, 7, 2, 10]);
    expect(resistorBands(1_000_000, 10)).toEqual([1, 0, 5, 11]);
    expect(resistorBands(10_000, 1)).toEqual([1, 0, 0, 2, 1]);
    expect(resistorBands(4.7)).toEqual([4, 7, 10, 10]);
    expect(resistorBands(0.47)).toEqual([4, 7, 11, 10]);
    expect(resistorBands(999)).toEqual([1, 0, 2, 10]);
    expect(resistorBands(0)).toEqual([0]);
  });

  it('gives a small capacitor its three figures', () => {
    expect(capacitorCode(100e-9)).toBe('104');
    expect(capacitorCode(4.7e-9)).toBe('472');
    expect(capacitorCode(22e-12)).toBe('22');
    expect(capacitorCode(1e-6)).toBe('105');
    expect(capacitorCode(99.9e-9)).toBe('104');
  });

  it('draws one band more for a 1 % resistor', () => {
    const count = (props: Record<string, number>): number => meshes(made(example('resistor'), props).object).reduce((sum, m) => sum + m.geometry.getAttribute('position').count, 0);
    expect(count({ ohms: 10_000, tolerance: 1 })).toBeGreaterThan(count({ ohms: 10_000, tolerance: 5 }));
  });
});

describe('a model at work', () => {
  it('lights an LED, and says so only when it changed', () => {
    const led = made(real('led'));
    const lens = meshes(led.object).find((m) => 'emissiveIntensity' in m.material && (m.material as Material & { emissiveIntensity: number }).transparent)!;
    const light = lens.material as Material & { emissiveIntensity: number; color: { getHex(): number } };
    expect(light.emissiveIntensity).toBe(0);
    expect(led.live({ ...IDLE, glow: 0.5 })).toBe(true);
    expect(led.live({ ...IDLE, glow: 0.5 })).toBe(false);
    expect(light.emissiveIntensity).toBeGreaterThan(0);
    const red = light.color.getHex();
    expect(led.change({ colour: 'green' })).toBe(true);
    expect(light.color.getHex()).not.toBe(red);
    led.dispose();
  });

  it('turns the knob of a potentiometer without a new model, but asks for a new resistor', () => {
    const pot = made(real('potentiometer'), { position: 0 });
    const turnOf = (): number[] => pot.object.children.flatMap((c) => [c.rotation.y, ...c.children.map((g) => g.rotation.y)]);
    const before = turnOf();
    expect(pot.change({ position: 0 })).toBe(true);
    expect(turnOf()).toEqual(before);
    expect(pot.change({ position: 100 })).toBe(true);
    expect(turnOf()).not.toEqual(before);
    pot.dispose();
    const resistor = made(real('resistor'));
    expect(resistor.change({})).toBe(true);
    expect(resistor.change({ ohms: 330 })).toBe(false);
    resistor.dispose();
  });

  it('turns a servo and presses a button', () => {
    for (const [type, state] of [['servo', { ...IDLE, degrees: 120 }], ['push-button', { ...IDLE, pressed: true }]] as const) {
      const model = made(example(type));
      model.live(IDLE);
      expect(model.live(state), type).toBe(true);
      expect(model.live(state), type).toBe(false);
      model.dispose();
    }
  });

  it('shows what a display is given', () => {
    const digit = made(example('seven-segment'));
    const colours = (): number[] => meshes(digit.object).flatMap((m) => (m.material.type === 'MeshBasicMaterial' ? [...(m.geometry.getAttribute('color').array as Float32Array)] : []));
    const dark = colours();
    const shown = { part: 'p', wide: 8, high: 1, dots: Uint8Array.of(255, 255, 0, 0, 0, 0, 0, 0) };
    expect(digit.live({ ...IDLE, shown })).toBe(true);
    expect(digit.live({ ...IDLE, shown })).toBe(false);
    expect(colours()).not.toEqual(dark);
    expect(digit.live(IDLE)).toBe(true);
    expect(colours()).toEqual(dark);
    digit.dispose();
  });
});

describe('a full bench', () => {
  // Sixty parts as a busy project has them: mostly small ones, some chips, a few displays and motors, a board.
  const mix = ['resistor', 'led', 'resistor', 'led', 'capacitor', '74hc595', 'push-button', 'potentiometer', '2n3904', 'led-rgb', 'seven-segment', 'servo'];
  const bench = (): PartModel[] => [
    ...Array.from({ length: 56 }, (_, i) => made(PARTS.find((p) => p.type === mix[i % mix.length] && p.body) ?? example(mix[i % mix.length]!))),
    ...['lcd-1602', 'oled', 'led-matrix'].map((type) => made(example(type))),
    made(real('arduino-uno')),
  ];
  const middle = (of: number[]): number => [...of].sort((a, b) => a - b)[of.length >> 1]!;

  it('is drawn in few goes', () => {
    const all = bench();
    const small = all.slice(0, 59).reduce((sum, model) => sum + meshes(model.object).length, 0);
    // Under three for each part on average; what is printed on a part adds one more where there is a page.
    expect(small).toBeLessThan(59 * 3);
    for (const model of all) model.dispose();
  });

  it('shows what every part is doing in well under 2 ms, and in next to nothing when nothing changed', () => {
    const all = bench();
    const pictures = [0, 1].map((n) => ({ part: 'p', wide: 8, high: 8, dots: new Uint8Array(64).fill(n * 255) }));
    const states: PartState[] = Array.from({ length: 40 }, (_, i) => ({ glow: (i % 10) / 10, shown: pictures[i % 2]!, degrees: i * 9, pressed: i % 2 === 0 }));
    const frame = (state: PartState): number => {
      const from = performance.now();
      for (const model of all) model.live(state);
      return performance.now() - from;
    };
    for (const state of states) frame(state);
    const busy = Array.from({ length: 200 }, (_, i) => frame(states[i % states.length]!));
    const still = Array.from({ length: 200 }, () => frame(states[0]!));
    expect(middle(busy)).toBeLessThan(1);
    expect(middle(still)).toBeLessThan(0.2);
    for (const model of all) model.dispose();
  });
});

describe('freeing', () => {
  it('frees every shape and material of its own when a model is disposed, and the shared ones only at the end', () => {
    const model = made(example('led'));
    const own = meshes(model.object);
    let freed = 0;
    const shared = own.filter((m) => m.geometry.getAttribute('color') && m.material.vertexColors && m.material.type === 'MeshStandardMaterial');
    expect(shared.length).toBeGreaterThan(0);
    for (const mesh of shared) mesh.geometry.addEventListener('dispose', () => freed++);
    let common = 0;
    for (const mesh of shared) mesh.material.addEventListener('dispose', () => common++);
    const lens = own.find((m) => m.material.transparent)!;
    let lensFreed = false;
    lens.material.addEventListener('dispose', () => (lensFreed = true));
    model.dispose();
    expect(freed).toBe(shared.length);
    expect(lensFreed).toBe(true);
    expect(model.object.children).toEqual([]);
    // The surfaces are shared by every model: one more model must still find them.
    expect(common).toBe(0);
    made(example('led')).dispose();
    freeModels();
    expect(common).toBeGreaterThan(0);
  });

  it('has a picture file for every part that a list shows, and no file is left over', async () => {
    const files = readdirSync(fileURLToPath(new URL('../src/models/pictures/', import.meta.url))).sort();
    expect(files).toEqual(PICTURED.map((def) => `${def.type}.webp`).sort());
    expect(REAL.filter((def) => !files.includes(`${def.type}.webp`))).toEqual([]);
    for (const def of PICTURED) expect(await partPicture(def)).toMatch(new RegExp(`/${def.type}[^/]*\\.webp`));
    // No file: the list draws the part's symbol.
    expect(await partPicture({ ...example('led'), type: 'no-such-part' })).toBeNull();
  });
});

// Every 3D part side by side, to look at and to test. Not in the desktop app.
// `?kinds` shows one part of each kind, `?only=led,resistor` a few, `?from=24&count=24` a part of the list, `?size=320` makes them bigger,
// `?live` shows them at work (lit, turned, pressed). `?shipped` shows the picture files that the app ships, each on a light and
// on a dark tile. `?files` draws nothing and waits for make-pictures.mjs, which asks for one picture file after the other.
import type { PartDef, Shown } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { partPicture, type PartState } from '../src/models/index.ts';
import { PICTURED } from './pictured.ts';
import { portrait, PICTURE } from './portrait.ts';
import { EXAMPLES } from './sheet-parts.ts';

const query = new URLSearchParams(location.search);
const only = query.get('only')?.split(',');
const wide = Number(query.get('size')) || 160;
const high = Math.round((wide * PICTURE.high) / PICTURE.wide);

/** Something to show for every kind of display: a pattern that tells which way up it is. */
function shownFor(def: PartDef): Shown | null {
  const dots = (w: number, h: number, at: (x: number, y: number) => number, colour = false): Shown => {
    const all = new Uint8Array(w * h * (colour ? 3 : 1));
    for (let i = 0; i < all.length; i++) all[i] = at(i % (w * (colour ? 3 : 1)), Math.floor(i / (w * (colour ? 3 : 1))));
    return { part: 'p', wide: w, high: h, dots: all, ...(colour ? { colour } : {}) };
  };
  // The figure 2 and its point: segments a, b, d, e, g.
  const two = [255, 255, 0, 255, 255, 0, 255, 255];
  switch (def.body?.shape) {
    case 'seven-segment':
      return dots(8, 1, (x) => two[x] ?? 0);
    case 'four-digits':
      return dots(32, 1, (x) => (x < 8 ? [0, 255, 255, 0, 0, 0, 0, 0][x] : x === 15 ? 255 : x % 8 === 7 ? 0 : two[x % 8]) ?? 0);
    case 'bargraph':
      return dots(10, 1, (x) => (x < 6 ? 255 : 0));
    case 'led-rgb':
      return dots(3, 1, (x) => [255, 60, 0][x] ?? 0);
    case 'pixel-ring':
    case 'pixel-strip':
      return dots(Number(def.body.marking) || 8, 1, (x) => (Math.floor(x / 3) % 3 === x % 3 ? 255 : Math.floor(x / 3) === 0 ? 255 : 0), true);
    case 'led-matrix':
      return dots(8, 8, (x, y) => (x === 0 || y === 0 || x === y ? 255 : 0));
    case 'oled':
      return dots(128, 64, (x, y) => (y < 2 || x < 2 || (x - 20) ** 2 + (y - 30) ** 2 < 200 || (y > 50 && x % 4 < 2 && x < 64) ? 255 : 0));
    case 'lcd-1602':
      return dots(80, 16, (x, y) => (y < 8 ? (x % 5 === 0 || y === 0 ? 255 : 0) : x < 40 && (x + y) % 2 ? 255 : 0));
    default:
      return null;
  }
}

const stateFor = (def: PartDef): PartState => ({ glow: 1, shown: shownFor(def), degrees: 30, pressed: true });

const kindOf = (p: PartDef): string => `${p.body?.shape} ${p.body?.legs.length} ${p.body?.mounts}`;
const REAL = PARTS.filter((p) => p.body);
const realKinds = new Set(REAL.map(kindOf));
// The examples show only what no real part shows yet.
const parts = [...REAL, ...EXAMPLES.filter((p) => !realKinds.has(kindOf(p))).map((p) => ({ ...p, name: `(${p.name})`, type: `example ${p.type}` }))]
  .filter((p) => !only || only.some((word) => p.type.includes(word) || p.body?.shape === word))
  // Seventy chips differ only in what is printed on them: one of each shape and number of legs shows every model.
  .filter((p, i, all) => !query.has('kinds') || all.findIndex((q) => kindOf(q) === kindOf(p)) === i)
  .slice(Number(query.get('from')) || 0)
  .slice(0, Number(query.get('count')) || undefined);

/** A picture file: drawn large, made small with care, and packed. `edge` is how solid its most solid dot on the rim is, of 255. */
async function asFile(def: PartDef): Promise<{ file: string; edge: number } | null> {
  const large = new Image();
  large.src = (await portrait(def, { ...PICTURE, sharp: 2 })) ?? '';
  const ctx = Object.assign(document.createElement('canvas'), { width: PICTURE.wide, height: PICTURE.high }).getContext('2d');
  if (!large.src || !ctx) return null;
  await large.decode();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(large, 0, 0, PICTURE.wide, PICTURE.high);
  const dots = ctx.getImageData(0, 0, PICTURE.wide, PICTURE.high).data;
  let edge = 0;
  for (let y = 0; y < PICTURE.high; y++)
    for (let x = 0; x < PICTURE.wide; x += y === 0 || y === PICTURE.high - 1 ? 1 : PICTURE.wide - 1) edge = Math.max(edge, dots[(y * PICTURE.wide + x) * 4 + 3] ?? 0);
  return { file: ctx.canvas.toDataURL('image/webp', 0.9), edge };
}

const TILES = ['#f3f4f6', '#15171c'];

const sheet = document.getElementById('sheet');
if (query.has('files')) {
  const byType = new Map(PICTURED.map((def) => [def.type, def]));
  Object.assign(window, {
    anuPictures: {
      types: [...byType.keys()],
      draw: (type: string) => {
        const def = byType.get(type);
        return def ? asFile(def) : Promise.resolve(null);
      },
    },
  });
} else if (sheet && query.has('shipped')) {
  Object.assign(sheet.style, { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 330px)', gap: '6px', padding: '12px' });
  for (const el of [document.documentElement, document.body]) Object.assign(el.style, { overflow: 'auto', height: 'auto' });
  let left = PICTURED.length * TILES.length;
  sheet.dataset.left = String(left);
  for (const def of PICTURED) {
    const cell = document.createElement('figure');
    Object.assign(cell.style, { margin: '0', font: '11px sans-serif', textAlign: 'center' });
    for (const tile of TILES) {
      const img = Object.assign(document.createElement('img'), { width: 160, height: 120, alt: def.type });
      img.style.background = tile;
      const done = (drawn: boolean): void => {
        img.dataset.drawn = drawn ? 'yes' : 'no';
        sheet.dataset.left = String(--left);
      };
      img.onload = () => done(true);
      img.onerror = () => done(false);
      void partPicture(def).then((address) => (address ? (img.src = address) : done(false)));
      cell.append(img);
    }
    cell.append(Object.assign(document.createElement('figcaption'), { textContent: def.name }));
    sheet.append(cell);
  }
} else if (sheet) {
  Object.assign(sheet.style, { display: 'grid', gridTemplateColumns: `repeat(auto-fill, ${wide}px)`, gap: '8px', padding: '12px' });
  // The window's own style sheet keeps the page from scrolling.
  for (const el of [document.documentElement, document.body]) Object.assign(el.style, { overflow: 'auto', height: 'auto' });
  let left = parts.length;
  sheet.dataset.left = String(left);
  for (const def of parts) {
    const cell = document.createElement('figure');
    Object.assign(cell.style, { margin: '0', font: '11px sans-serif', textAlign: 'center' });
    const img = document.createElement('img');
    img.width = wide;
    img.height = high;
    img.alt = def.type;
    const name = document.createElement('figcaption');
    name.textContent = `${def.name} · ${def.body?.shape ?? ''}`;
    cell.append(img, name);
    sheet.append(cell);
    void portrait(def, { wide, high, ...(query.has('live') ? { state: stateFor(def) } : {}) }).then((picture) => {
      if (picture) img.src = picture;
      img.dataset.drawn = picture ? 'yes' : 'no';
      sheet.dataset.left = String(--left);
    });
  }
}

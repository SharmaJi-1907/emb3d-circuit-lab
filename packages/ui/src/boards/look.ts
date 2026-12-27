// What the 3D model is made of: one material for each kind of surface, and the three simple shapes everything is built from.
// The colours come from the style sheet (styles/boards.css), like every colour in the window.
import type { Solid } from '@anu/contract';
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, type BufferGeometry } from 'three';

/** Each colour and the name it has in the style sheet. */
const COLOURS = {
  maskTeal: '--board-mask-teal',
  maskBlue: '--board-mask-blue',
  maskGreen: '--board-mask-green',
  maskBlack: '--board-mask-black',
  maskWhite: '--board-mask-white',
  edge: '--board-edge',
  silk: '--board-silk',
  silkDark: '--board-silk-dark',
  gold: '--board-gold',
  tin: '--board-tin',
  metal: '--board-metal',
  plastic: '--board-plastic',
  chip: '--board-chip',
  chipInk: '--board-chip-ink',
  metalInk: '--board-metal-ink',
  white: '--board-white',
  copper: '--board-copper',
  module: '--board-module',
  dark: '--board-dark',
  clear: '--board-clear',
  sky: '--board-sky',
  floor: '--board-floor',
  mark: '--board-mark',
  point: '--board-point',
  tag: '--board-tag',
  tagInk: '--board-tag-ink',
  red: '--light-red',
  green: '--light-green',
  yellow: '--light-yellow',
  blue: '--light-blue',
} as const;

export type ColourName = keyof typeof COLOURS;
export type Palette = Readonly<Record<ColourName, string>>;
export const COLOUR_NAMES = Object.keys(COLOURS) as readonly ColourName[];

/** The colours as the style sheet has them now, for the theme in use. */
export function readPalette(el: Element): Palette {
  const style = getComputedStyle(el);
  return Object.fromEntries(COLOUR_NAMES.map((name) => [name, style.getPropertyValue(COLOURS[name]).trim()])) as Palette;
}

/** The materials of the data, and those of the details the model adds. */
export type Surface = Solid['material'] | 'tin' | 'dark' | 'edge' | 'clear';

const SURFACES: Readonly<Record<Surface, readonly [colour: ColourName, metal: number, rough: number]>> = {
  board: ['module', 0.05, 0.6],
  metal: ['metal', 1, 0.42],
  gold: ['gold', 1, 0.26],
  plastic: ['plastic', 0, 0.42],
  chip: ['chip', 0, 0.72],
  white: ['white', 0, 0.5],
  copper: ['copper', 1, 0.5],
  tin: ['tin', 1, 0.36],
  dark: ['dark', 0, 0.95],
  edge: ['edge', 0, 0.8],
  clear: ['clear', 0, 0.25],
};

export interface Look {
  readonly palette: Palette;
  /** False where nothing can be painted (in the tests): then the model has its shapes but no printed text. */
  readonly paints: boolean;
  /** A cube, an upright cylinder and a blunt cone, each one unit in size. They are stretched into every part. */
  readonly box: BufferGeometry;
  readonly rod: BufferGeometry;
  readonly cone: BufferGeometry;
  material(surface: Surface): MeshStandardMaterial;
  dispose(): void;
}

/** `mirrors`: there is a room for metal to mirror. Without one metal would be black, so it is drawn as a shiny paint. */
export function makeLook(palette: Palette, paints: boolean, mirrors = true): Look {
  const materials = new Map<Surface, MeshStandardMaterial>();
  const [box, rod, cone] = [new BoxGeometry(1, 1, 1), new CylinderGeometry(0.5, 0.5, 1, 28), new CylinderGeometry(0.22, 0.5, 1, 16)];
  return {
    palette,
    paints,
    box,
    rod,
    cone,
    material(surface) {
      let made = materials.get(surface);
      if (!made) {
        const [colour, metalness, roughness] = SURFACES[surface];
        made = new MeshStandardMaterial({ color: palette[colour], metalness: mirrors ? metalness : metalness * 0.25, roughness });
        if (surface === 'clear') Object.assign(made, { transparent: true, opacity: 0.8 });
        materials.set(surface, made);
      }
      return made;
    },
    dispose() {
      for (const m of materials.values()) m.dispose();
      materials.clear();
      for (const g of [box, rod, cone]) g.dispose();
    },
  };
}

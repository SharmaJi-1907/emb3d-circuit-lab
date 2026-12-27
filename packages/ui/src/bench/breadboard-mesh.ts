// One breadboard as a 3D thing: a block of plastic with its print on top and its holes.
// The print is one picture; the holes are one small picture drawn many times, so 830 of them cost one step for the graphics card.
import { BoxGeometry, CanvasTexture, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { BOARD_SIZE, COLS, RAIL_COLS, RAILS, ROWS, boardZ, holeAt, type Hole } from './board.ts';
import { BOARD_COLOURS } from './look.ts';

/** Half the side of a hole with the slope round it, in millimetres. */
const RIM = 0.9;

function holes(): Hole[] {
  const all: Hole[] = [];
  for (let col = 1; col <= COLS; col++) for (const row of ROWS) all.push({ board: 0, col, row });
  for (const row of RAILS) for (const col of RAIL_COLS) all.push({ board: 0, col, row });
  return all;
}

/** The top of the board from above: `dots` picture dots for each millimetre. */
function paintTop(dots: number): HTMLCanvasElement {
  const [w, d] = BOARD_SIZE;
  const el = document.createElement('canvas');
  el.width = Math.round(w * dots);
  el.height = Math.round(d * dots);
  // Kept in ordinary memory: handing a picture that lives on the graphics card to the 3D view makes the card wait, and the browser complains.
  const c = el.getContext('2d', { willReadFrequently: true });
  if (!c) return el;
  const X = (x: number): number => (x + w / 2) * dots;
  const Y = (z: number): number => (z + d / 2) * dots;
  c.fillStyle = BOARD_COLOURS.plastic;
  c.fillRect(0, 0, el.width, el.height);
  c.fillStyle = BOARD_COLOURS.gap;
  c.fillRect(0, Y(-1.5), el.width, 3 * dots);
  c.fillStyle = BOARD_COLOURS.gapEdge;
  c.fillRect(0, Y(-1.5), el.width, 0.5 * dots);
  c.fillStyle = BOARD_COLOURS.groove;
  for (const z of [-16.5, 16.15]) c.fillRect(0, Y(z), el.width, 0.35 * dots);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = BOARD_COLOURS.print;
  c.font = `700 ${1.75 * dots}px sans-serif`;
  const [near, far] = [holeAt({ board: 0, col: 1, row: 'a' }).z, holeAt({ board: 0, col: 1, row: 'j' }).z];
  for (let col = 1; col <= COLS; col++) {
    if (col !== 1 && col % 5 !== 0) continue;
    const x = holeAt({ board: 0, col, row: 'a' }).x;
    for (const z of [near + 2.2, far - 2.2]) c.fillText(String(col), X(x), Y(z));
  }
  for (const row of ROWS) for (const side of [-1, 1]) c.fillText(row, X(side * (w / 2 - 1.5)), Y(holeAt({ board: 0, col: 1, row }).z));
  const line = (z: number, colour: string): void => {
    c.strokeStyle = colour;
    c.lineWidth = 0.4 * dots;
    c.beginPath();
    c.moveTo(X(-w / 2 + 3), Y(z));
    c.lineTo(X(w / 2 - 3), Y(z));
    c.stroke();
  };
  // The line of a rail runs on the side away from the other rail beside it.
  for (const row of RAILS) {
    const z = holeAt({ board: 0, col: 3, row }).z;
    const outwards = (row === 'n-' || row === 'f+' ? 1 : -1) * Math.sign(z);
    line(z + outwards * 1.9, row.endsWith('+') ? BOARD_COLOURS.plus : BOARD_COLOURS.minus);
  }
  return el;
}

/**
 * One hole from above: the plastic slopes down into it, darker on the side the light does not reach, and deep inside
 * a little of the metal clip shows. That is what makes it a hole and not a black dot.
 */
function paintHole(): HTMLCanvasElement {
  const size = 64;
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const c = el.getContext('2d', { willReadFrequently: true });
  if (!c) return el;
  c.fillStyle = BOARD_COLOURS.plastic;
  c.fillRect(0, 0, size, size);
  const slope = c.createLinearGradient(8, 8, size - 8, size - 8);
  slope.addColorStop(0, BOARD_COLOURS.rimShade);
  slope.addColorStop(1, BOARD_COLOURS.rimLight);
  c.fillStyle = slope;
  c.beginPath();
  c.roundRect(5, 5, size - 10, size - 10, 7);
  c.fill();
  const deep = c.createLinearGradient(0, 15, 0, size - 15);
  deep.addColorStop(0, BOARD_COLOURS.hole);
  deep.addColorStop(1, BOARD_COLOURS.clip);
  c.fillStyle = deep;
  c.beginPath();
  c.roundRect(15, 15, size - 30, size - 30, 4);
  c.fill();
  c.fillStyle = BOARD_COLOURS.hole;
  c.fillRect(size / 2 - 3, 17, 6, size - 34);
  return el;
}

export interface BreadboardLook {
  /** Makes the breadboard with this number, from 0. */
  make(board: number): Group;
  dispose(): void;
}

/** `sharp`: how well the print is filtered when seen at a flat angle. `fine`: a large picture of the print. */
export function breadboardLook(sharp: number, fine: boolean): BreadboardLook {
  const [w, d, high] = BOARD_SIZE;
  const print = new CanvasTexture(paintTop(fine ? 24 : 12));
  print.colorSpace = SRGBColorSpace;
  print.anisotropy = sharp;
  const side = new MeshStandardMaterial({ color: BOARD_COLOURS.side, roughness: 0.6 });
  const top = new MeshStandardMaterial({ map: print, roughness: 0.62 });
  const block = new BoxGeometry(w, high, d);
  const picture = new CanvasTexture(paintHole());
  picture.colorSpace = SRGBColorSpace;
  picture.anisotropy = sharp;
  // Lit and shaded like the plastic round it, so a hole in the shadow of a part is in the shadow too.
  const dark = new MeshStandardMaterial({ map: picture, roughness: 0.62 });
  const square = new PlaneGeometry(2 * RIM, 2 * RIM).rotateX(-Math.PI / 2);
  const places = holes().map((hole) => holeAt(hole));
  return {
    make(board) {
      const group = new Group();
      const body = new Mesh(block, [side, side, top, side, side, side]);
      body.position.y = -high / 2;
      body.castShadow = body.receiveShadow = true;
      const dots = new InstancedMesh(square, dark, places.length);
      dots.receiveShadow = true;
      const at = new Matrix4();
      places.forEach(({ x, z }, i) => dots.setMatrixAt(i, at.makeTranslation(x, 0.02, z)));
      group.add(body, dots);
      group.position.z = boardZ(board);
      return group;
    },
    dispose() {
      for (const thing of [print, picture, side, top, block, dark, square]) thing.dispose();
    },
  };
}

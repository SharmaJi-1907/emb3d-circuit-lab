// Every board Anu knows. A new board is one more folder of data and one more entry in `FILES`, in the order the user sees them.
import type { BoardDef } from '@anu/contract';
import * as blackpill from './blackpill/index.ts';
import * as bluepill from './bluepill/index.ts';
import * as d1Mini from './d1-mini/index.ts';
import * as esp32C3DevkitM1 from './esp32-c3-devkitm-1/index.ts';
import * as esp32DevkitV1 from './esp32-devkit-v1/index.ts';
import * as esp32S3DevkitC1 from './esp32-s3-devkitc-1/index.ts';
import * as leonardo from './leonardo/index.ts';
import * as mega from './mega/index.ts';
import * as micro from './micro/index.ts';
import * as microbitV2 from './microbit-v2/index.ts';
import * as nano from './nano/index.ts';
import * as nodemcuV2 from './nodemcu-v2/index.ts';
import type { BoardNotes } from './notes.ts';
import * as nucleoF401re from './nucleo-f401re/index.ts';
import { PICOS } from './pico/index.ts';
import * as proMini from './pro-mini/index.ts';
import * as teensy40 from './teensy40/index.ts';
import * as uno from './uno/index.ts';
import * as unoR4Minima from './uno-r4-minima/index.ts';
import * as xiaoEsp32c3 from './xiao-esp32c3/index.ts';
import * as xiaoRp2040 from './xiao-rp2040/index.ts';

export type { BoardNotes };

const FILES: readonly { readonly board: BoardDef; readonly notes: BoardNotes }[] = [
  uno,
  nano,
  mega,
  leonardo,
  micro,
  unoR4Minima,
  proMini,
  esp32DevkitV1,
  esp32S3DevkitC1,
  esp32C3DevkitM1,
  nodemcuV2,
  d1Mini,
  xiaoEsp32c3,
  ...PICOS,
  xiaoRp2040,
  teensy40,
  microbitV2,
  bluepill,
  blackpill,
  nucleoF401re,
];

export const BOARDS: readonly BoardDef[] = FILES.map((f) => f.board);

export const boardOf = (id: string): BoardDef | undefined => BOARDS.find((b) => b.id === id);

/** What is estimated on this board. It is shown wherever the board is. */
export const notesOf = (id: string): BoardNotes => FILES.find((f) => f.board.id === id)?.notes ?? { estimated: [] };

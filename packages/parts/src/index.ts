// Every part Anu knows. To add one: add its data to a file in this folder and to the list below.
import type { PartDef } from '@anu/contract';
import { basic } from './basic.ts';
import { boards } from './boards.ts';
import { chips } from './chips.ts';
import { diodes } from './diodes.ts';
import { outputs } from './outputs.ts';
import { passive } from './passive.ts';
import { sources } from './sources.ts';
import { switches } from './switches.ts';
import { transistors } from './transistors.ts';

export const PARTS: readonly PartDef[] = [...basic, ...sources, ...passive, ...diodes, ...transistors, ...switches, ...chips, ...boards, ...outputs];

const byType = new Map(PARTS.map((def) => [def.type, def]));

export const defOf = (type: string): PartDef | undefined => byType.get(type);

// Every part Anu knows. To add one: add its data to a file in this folder and to the list below.
import type { PartDef } from '@anu/contract';
import { basic } from './basic.ts';
import { boards } from './boards.ts';
import { boardsMega } from './boards-mega.ts';
import { boards3v3 } from './boards-3v3.ts';
import { boardsWiring } from './boards-wiring.ts';
import { chips } from './chips.ts';
import { counters } from './counters.ts';
import { diodes } from './diodes.ts';
import { displays } from './displays.ts';
import { flipFlops } from './flip-flops.ts';
import { gates } from './gates.ts';
import { lights } from './lights.ts';
import { logic } from './logic.ts';
import { motors } from './motors.ts';
import { outputs } from './outputs.ts';
import { passive } from './passive.ts';
import { sensors } from './sensors.ts';
import { sources } from './sources.ts';
import { switches } from './switches.ts';
import { transistors } from './transistors.ts';

export const PARTS: readonly PartDef[] = [...basic, ...sources, ...passive, ...diodes, ...transistors, ...switches, ...gates, ...flipFlops, ...counters, ...logic, ...chips, ...boards, ...boardsMega, ...boards3v3, ...boardsWiring, ...outputs, ...lights, ...displays, ...sensors, ...motors];

const byType = new Map(PARTS.map((def) => [def.type, def]));

export const defOf = (type: string): PartDef | undefined => byType.get(type);

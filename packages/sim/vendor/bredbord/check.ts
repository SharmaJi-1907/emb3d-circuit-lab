// Fails to compile when index.d.ts says something the engine doesn't.
import * as engine from './engine/sim/simulator';
import * as generator from './engine/generator';
import * as nano from './engine/sim/nano';
import * as roms from './engine/roms';
import type * as told from './index.js';

export const simulator: new () => told.Simulator = engine.Simulator;
export const ohms: typeof told.GENERATOR_OHMS = generator.GENERATOR_OHMS;
export const parse: typeof told.parseFirmwareHex = nano.parseFirmwareHex;
export const encode: typeof told.encodeBytes = roms.encodeBytes;

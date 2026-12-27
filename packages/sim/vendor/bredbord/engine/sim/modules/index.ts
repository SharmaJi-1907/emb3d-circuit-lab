// The chip on each module (`ModuleDef` in parts.ts), by the part's id.

import type { ChipModel } from '../chips';
import { IRF9540_MODEL, L7805_MODEL, LD1117V33_MODEL, MOSFET_MODEL } from './power';
import type { Sounding } from '../sound';
import { ACTIVE_BUZZER_MODEL } from './buzzer';
import { MOTOR_MODEL } from './motor';

/** What a module's model keeps while it has power (`ChipState.module`). */
export interface ModuleState {
  /** What it's doing, in a few words for its card: "Turned to 90°". */
  says?(): string;
  /**
   * What's harming it or stopping it, as a problem of the circuit's: null for nothing. `keep` as in `Problem`. One
   * that's `heat` only counts once it has lasted: a capacitor filling makes no difference to a heatsink.
   */
  trouble?(): { message: string; keep?: number; heat?: true } | null;
  /** The sound it makes, for the speakers. */
  readonly sound?: Sounding;
}

export const MODULE_MODELS: Readonly<Record<string, ChipModel>> = {
  'motor-dc': MOTOR_MODEL,
  'buzzer-active': ACTIVE_BUZZER_MODEL,
  IRLZ44N: MOSFET_MODEL,
  IRF9540: IRF9540_MODEL,
  L7805: L7805_MODEL,
  LD1117V33: LD1117V33_MODEL,
};

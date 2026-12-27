// What Anu knows at the moment a question is asked, put together for `@anu/search`. Nothing here touches the page.
import type { BoardDef, BuildIssue, PartDef } from '@anu/contract';
import { Meter, METER_VALUES } from '@anu/contract';
import type { Known, KnownCommand, KnownExample, LiveValues } from '@anu/search';
import type { Command } from '../app/commands.ts';
import type { Editor } from '../app/editor.ts';
import type { Example } from '../app/examples.ts';
import type { Live } from '../app/live.ts';

export interface AskData {
  readonly editor: Editor;
  readonly live: Live;
  readonly commands: { readonly list: readonly Command[] };
  readonly parts: readonly PartDef[];
  readonly boards: readonly BoardDef[];
  readonly examples: readonly Example[];
  /** What the last build found. Null: nothing was built yet. */
  issues?(): readonly BuildIssue[] | null;
}

/** The commands that open an example have this before the example's id. They are offered as examples, not as commands. */
export const EXAMPLE_COMMAND = 'example-';

export const commandsFor = (list: readonly Command[]): KnownCommand[] =>
  list
    .filter((c) => !c.id.startsWith(EXAMPLE_COMMAND))
    .map((c) => ({ id: c.id, name: c.name, group: c.group, ...(c.screen === undefined ? {} : { screen: c.screen }), ...(c.keys ? { keys: c.keys } : {}), ...(c.words ? { words: c.words } : {}) }));

export const examplesFor = (examples: readonly Example[]): KnownExample[] =>
  examples.map((x) => ({ id: x.id, name: x.name, about: x.about, types: [...new Set(Object.values(x.parts).map((p) => p.type))] }));

/**
 * The values on the screen now, numbered for the circuit as it is now. They are read pin by pin through `Live`,
 * which knows which circuit its newest frame belongs to. So a part that was added a moment ago has no value yet,
 * and never the value of another part.
 */
export function liveNow(editor: Editor, live: Live): LiveValues | null {
  const frame = live.frame;
  if (!live.on || !frame) return null;
  const { netlist } = live.nets;
  const volts = new Float32Array(netlist.netCount).fill(NaN);
  const amps = new Float32Array(netlist.parts.reduce((sum, p) => sum + p.nets.length, 0)).fill(NaN);
  const meters = new Float32Array(netlist.parts.length * METER_VALUES).fill(NaN);
  let slot = 0;
  netlist.parts.forEach((part, at) => {
    const pins = editor.defOf(part.type)?.pins ?? [];
    part.nets.forEach((net, i) => {
      const pin = pins[i];
      if (pin) {
        const here = live.volts({ part: part.id, pin: pin.id });
        if (!Number.isNaN(here)) volts[net] = here;
        amps[slot] = live.amps(part.id, pin.id);
      }
      slot++;
    });
    for (const key of Object.keys(Meter) as (keyof typeof Meter)[]) meters[at * METER_VALUES + Meter[key]] = live.meter(part.id, key);
  });
  const here = new Set(netlist.parts.map((p) => p.id));
  // A warning about a part that was just removed says nothing about this circuit.
  const warnings = frame.warnings.filter((w) => w.parts.every((id) => here.has(id)));
  return { time: frame.time, volts, amps, meters, warnings };
}

export function knownNow(data: AskData): Known {
  const issues = data.issues?.();
  return {
    parts: data.parts,
    boards: data.boards,
    circuit: data.editor.circuit,
    netlist: data.live.nets.netlist,
    live: liveNow(data.editor, data.live),
    ...(issues === undefined ? {} : { issues }),
    commands: commandsFor(data.commands.list),
    examples: examplesFor(data.examples),
  };
}

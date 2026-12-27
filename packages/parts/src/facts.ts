// The lines of a part's data sheet, kept short to write.
import type { Fact } from '@anu/contract';

/** Lines under one heading, all from the same place in `sources`. Without a heading: what the part is. */
export const facts = (source: number, group: Fact['group'] | null, rows: Readonly<Record<string, string>>): Fact[] =>
  Object.entries(rows).map(([name, value]) => (group ? { name, value, source, group } : { name, value, source }));

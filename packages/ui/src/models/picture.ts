// Small pictures of parts for lists. They are drawn once, when the app is made, and shipped as files (see
// dev/make-pictures.mjs): drawing one in 3D costs over half a second of the window's time where there is no graphics card.
import type { PartDef } from '@anu/contract';

const FILES = import.meta.glob<string>('./pictures/*.webp', { eager: true, query: '?url', import: 'default' });
const addresses = new Map(Object.entries(FILES).map(([path, address]) => [path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), address]));

/** The address of a small picture of the part in 3D, with a clear background. Null: there is none, draw its symbol. */
export function partPicture(def: PartDef): Promise<string | null> {
  return Promise.resolve(addresses.get(def.type) ?? null);
}

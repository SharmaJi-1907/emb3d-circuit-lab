import type { Point } from '@anu/contract';
import type { Command } from '@anu/document';
import { defOf } from '@anu/parts';
import { Editor } from '../src/app/editor.ts';

export { defOf };

export const newEditor = (): Editor => new Editor(defOf);

export function add(editor: Editor, type: string, x: number, y: number, more: Partial<Extract<Command, { do: 'add-part' }>> = {}): string {
  return editor.doc.run('Add', { do: 'add-part', type, at: { x, y }, ...more }).find((c) => c.table === 'parts')!.id;
}

export const pin = (part: string, name: string): { part: string; pin: string } => ({ part, pin: name });

export function wire(editor: Editor, from: Extract<Command, { do: 'add-wire' }>['from'], to: Extract<Command, { do: 'add-wire' }>['to'], bends: Point[] = []): string {
  return editor.doc.run('Wire', { do: 'add-wire', from, to, bends }).filter((c) => c.table === 'wires' && !c.before).at(-1)!.id;
}

// Saving and safety copies, with a made-up disk and with the questions answered in advance.
import type { Host, ProjectFiles, SaveResult } from '@anu/contract';
import { filesOf, newProject } from '@anu/document';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Editor } from '../src/app/editor.ts';
import { Files } from '../src/app/files.ts';
import { browserCode } from '../src/browser-code.ts';

const asked = vi.hoisted(() => ({ titles: [] as string[], answers: [] as (string | null)[] }));
vi.mock('../src/app/dialogs.ts', () => {
  const ask = (title: string): Promise<string | null> => (asked.titles.push(title), Promise.resolve(asked.answers.shift() ?? null));
  return { ask, tell: ask };
});
vi.mock('../src/core/dom.ts', () => ({ finishTyping: () => {} }));

const NEVER_SAVED = '';
let copies: Map<string, ProjectFiles>;
let disk: Host & { opens: Awaited<ReturnType<Host['open']>> | Error; saves: SaveResult | Error; stuck: boolean; close: () => Promise<boolean> };
let editor: Editor;
let files: Files;
let news: string[];
/** What the window said about which project it has. */
let shown: Parameters<Host['showing']>[0][];

const change = (): void => void editor.run('Add', { do: 'add-part', type: 'resistor', at: { x: 0, y: 4 * editor.circuit.parts.size } });
const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const project = (name: string): ProjectFiles => filesOf(newProject(name));

beforeEach(() => {
  vi.useFakeTimers();
  asked.titles = [];
  asked.answers = [];
  copies = new Map();
  news = [];
  shown = [];
  disk = {
    sim: { send: () => {}, listen: () => {} },
    code: browserCode(),
    opens: null,
    saves: { ok: true, ticket: 'lamp', folder: 'Untitled' },
    stuck: false,
    close: () => Promise.resolve(true),
    open: async () => {
      if (disk.opens instanceof Error) throw disk.opens;
      return disk.opens;
    },
    save: async () => {
      if (disk.saves instanceof Error) throw disk.saves;
      return disk.saves;
    },
    showing: async (project) => void shown.push(project),
    autosave: async (content, ticket = NEVER_SAVED) => void copies.set(ticket, content),
    recover: async () => copies.get(NEVER_SAVED) ?? null,
    forget: async (ticket = NEVER_SAVED) => {
      if (disk.stuck) throw new Error('EACCES');
      copies.delete(ticket);
    },
    onClose: (ask) => void (disk.close = ask),
  };
  editor = new Editor(defOf);
  files = new Files(disk, editor);
  files.news.on((text) => news.push(text));
});
afterEach(() => void vi.useRealTimers());

it('keeps a copy every few seconds, also while the user never pauses', async () => {
  for (let i = 0; i < 10; i++) {
    change();
    await wait(1000);
  }
  expect(copies.size).toBe(1);
});

it('closes also when the old copy cannot be removed, and says so', async () => {
  change();
  await wait(5000);
  disk.stuck = true;
  asked.answers = ['no'];
  expect(await disk.close()).toBe(true);
  expect(news.join()).toContain('could not be removed');
});

it('has saved when the files are written, also when the old copy cannot be removed', async () => {
  change();
  await wait(5000);
  disk.stuck = true;
  expect(await files.save()).toBe(true);
  expect(files.unsaved).toBe(false);
});

it('leaves no older copy in the folder it saves into', async () => {
  copies.set('lamp', project('Older'));
  change();
  await files.save();
  expect(copies.size).toBe(0);
});

it('keeps the copy when the user lets the work go but then opens nothing', async () => {
  change();
  await wait(5000);
  asked.answers = ['no'];
  await files.open();
  expect(files.unsaved).toBe(true);
  expect(copies.size).toBe(1);
  // It goes when another project has really taken its place.
  disk.opens = { ticket: 'b', folder: 'B', files: project('B') };
  asked.answers = ['no'];
  await files.open();
  expect(files.name).toBe('B');
  expect(copies.size).toBe(0);
});

it('does not offer the work that the user has just let go', async () => {
  await files.save();
  change();
  await wait(5000);
  disk.opens = { ticket: 'lamp again', folder: 'Untitled', files: project('Untitled'), recovered: copies.get('lamp')! };
  asked.answers = ['no'];
  await files.open();
  expect(asked.titles).toEqual(['Save your work?']);
  expect(editor.circuit.parts.size).toBe(0);
});

it('tells the host which project it has: a new one, an opened one, and the old one again when another cannot be opened', async () => {
  await files.start();
  expect(shown.at(-1)).toEqual({ cameBack: false });
  disk.opens = { ticket: 'theirs', folder: 'Theirs', files: project('Theirs') };
  await files.open();
  expect(shown.at(-1)).toEqual({ ticket: 'theirs', cameBack: false });
  // A folder that is read but holds no project Anu can use.
  shown = [];
  disk.opens = { ticket: 'broken', folder: 'Broken', files: {} };
  await files.open();
  expect(files.name).toBe('Theirs');
  expect(shown).toEqual([{ ticket: 'theirs', cameBack: false }]);
  await files.fresh();
  expect(shown.at(-1)).toEqual({ cameBack: false });
});

it('tells the host when unsaved work came back, and when it was thrown away', async () => {
  copies.set(NEVER_SAVED, project('Old'));
  asked.answers = ['yes'];
  await files.start();
  expect(files.name).toBe('Old');
  expect(shown.at(-1)).toEqual({ cameBack: true });
  asked.answers = ['no'];
  const second = new Files(disk, new Editor(defOf));
  await second.start();
  expect(shown.at(-1)).toEqual({ cameBack: false });
  expect(copies.size).toBe(0);
});

it('leaves no copy behind when everything was undone before closing', async () => {
  change();
  await wait(5000);
  editor.doc.undo();
  expect(await disk.close()).toBe(true);
  expect(copies.size).toBe(0);
});

it('says why a project cannot be opened or saved, and keeps the old one', async () => {
  change();
  asked.answers = ['no'];
  disk.opens = new Error('You are not allowed to read this folder.');
  await files.open();
  disk.saves = new Error('broken');
  expect(await files.save()).toBe(false);
  expect(asked.titles).toEqual(['Save your work?', 'This project cannot be opened', 'Not saved']);
  expect(editor.circuit.parts.size).toBe(1);
});

/** A save that takes as long as the test wants. */
function slowSave(): { finish(): void; count: number } {
  const slow = { finish: (): void => {}, count: 0 };
  disk.save = () => {
    slow.count++;
    return new Promise((done) => (slow.finish = (): void => done({ ok: true, ticket: 'lamp', folder: 'Untitled' })));
  };
  return slow;
}

it('answers a close that comes while a save is running, after the save', async () => {
  change();
  const slow = slowSave();
  const saving = files.save();
  let answer: boolean | undefined;
  const closing = disk.close().then((a) => (answer = a));
  await wait(0);
  // Not refused, and not answered before the work is safe.
  expect(answer).toBeUndefined();
  slow.finish();
  expect(await saving).toBe(true);
  await closing;
  expect(answer).toBe(true);
  // Saved by then, so there was nothing to ask.
  expect(asked.titles).toEqual([]);
});

it('makes the new page that was asked for while a save was running', async () => {
  change();
  const slow = slowSave();
  const saving = files.save();
  const made = files.fresh();
  await wait(0);
  expect(editor.circuit.parts.size).toBe(1);
  slow.finish();
  expect(await saving).toBe(true);
  expect(await made).toBe(true);
  expect(editor.circuit.parts.size).toBe(0);
  expect(files.onDisk).toBe(false);
});

it('saves once when Save is asked twice, and both get the answer', async () => {
  change();
  const slow = slowSave();
  const first = files.save();
  const second = files.save();
  await wait(0);
  slow.finish();
  expect(await Promise.all([first, second])).toEqual([true, true]);
  expect(slow.count).toBe(1);
});

it('does not save the next project with a Save that was meant for the last one', async () => {
  change();
  asked.answers = ['no'];
  const slow = slowSave();
  // The new page is still asking whether to save, and a Save comes in meanwhile.
  const made = files.fresh();
  const saved = files.save();
  expect(await made).toBe(true);
  expect(await saved).toBe(false);
  expect(slow.count).toBe(0);
});

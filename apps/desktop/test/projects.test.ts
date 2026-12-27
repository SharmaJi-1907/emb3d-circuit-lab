import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filesOf, newProject } from '@anu/document';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { folderName, Projects } from '../src/projects.ts';

let root: string;
let answers: { open?: string; save?: string; replace?: boolean };
let projects: Projects;
const files = filesOf(newProject('Blink', 'blink1'));
const other = filesOf(newProject('Other', 'other1'));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'anu-desktop-'));
  answers = {};
  projects = new Projects(
    { folderToOpen: async () => answers.open, folderToSave: async () => answers.save, replace: async () => answers.replace ?? false },
    join(root, 'home'),
  );
});
afterEach(async () => {
  await chmod(root, 0o700);
  await rm(root, { recursive: true, force: true });
});

it('saves a new project, then saves it again without asking', async () => {
  answers.save = join(root, 'Blink');
  const first = await projects.save(files, { name: 'Blink' });
  expect(first).toMatchObject({ ok: true, folder: 'Blink' });
  answers.save = undefined;
  if (first.ok) expect(await projects.save(other, { name: 'Blink', ticket: first.ticket })).toMatchObject({ ok: true, ticket: first.ticket });
  answers.open = join(root, 'Blink');
  expect((await projects.open())?.files).toEqual(other);
});

it('does not write over somebody else’s change until told to', async () => {
  answers.save = answers.open = join(root, 'Blink');
  await projects.save(files, { name: 'Blink' });
  const opened = (await projects.open())!;
  await writeFile(join(root, 'Blink', 'anu.json'), other['anu.json']!);
  expect(await projects.save(files, { name: 'Blink', ticket: opened.ticket })).toMatchObject({ ok: false, reason: 'changed-on-disk' });
  expect(await projects.save(files, { name: 'Blink', ticket: opened.ticket, force: true })).toMatchObject({ ok: true });
  expect((await projects.open())?.files).toEqual(files);
});

it('asks before replacing another project', async () => {
  answers.save = answers.open = join(root, 'Blink');
  await projects.save(files, { name: 'Blink' });
  expect(await projects.save(other, { name: 'Other' })).toMatchObject({ ok: false, reason: 'cancelled' });
  expect((await projects.open())?.files).toEqual(files);
  answers.replace = true;
  expect(await projects.save(other, { name: 'Other' })).toMatchObject({ ok: true });
  expect((await projects.open())?.files).toEqual(other);
});

it('says plainly why it could not save', async () => {
  await mkdir(join(root, 'locked'));
  await chmod(join(root, 'locked'), 0o500);
  answers.save = join(root, 'locked', 'Blink');
  expect(await projects.save(files, { name: 'Blink' })).toEqual({ ok: false, reason: 'failed', text: 'You are not allowed to write in this folder. Choose another one.' });
  await writeFile(join(root, 'a-file'), '');
  answers.save = join(root, 'a-file');
  expect(await projects.save(files, { name: 'Blink' })).toMatchObject({ ok: false, text: expect.stringContaining('already a file') });
});

it('offers unsaved work back only when it differs from the saved project', async () => {
  answers.save = answers.open = join(root, 'Blink');
  await projects.save(files, { name: 'Blink' });
  const { ticket } = (await projects.open())!;
  await projects.autosave(files, ticket);
  expect((await projects.open())?.recovered).toBeUndefined();
  await projects.autosave(other, ticket);
  expect((await projects.open())?.recovered).toEqual(other);
  await projects.forget(ticket);
  expect((await projects.open())?.recovered).toBeUndefined();
});

it('keeps work that was never saved in its own place', async () => {
  expect(await projects.recover()).toBeNull();
  await projects.autosave(files);
  expect(await projects.recover()).toEqual(files);
  expect(await readdir(root)).toEqual(['home']);
  await projects.forget();
  expect(await projects.recover()).toBeNull();
  await expect(projects.autosave(files, 'made-up-ticket')).rejects.toThrow('not open');
});

it('offers a saved project’s work again after the window crashed', async () => {
  answers.save = answers.open = join(root, 'Blink');
  await projects.save(files, { name: 'Blink' });
  const { ticket } = (await projects.open())!;
  await projects.autosave(other, ticket);
  await projects.rescue();
  expect(await projects.recover()).toEqual(other);
  expect((await projects.open())?.recovered).toBeUndefined();
});

it('says plainly why it could not open, without any path', async () => {
  answers.open = join(root, 'Blink');
  await mkdir(join(root, 'Blink', 'anu.json'), { recursive: true });
  await expect(projects.open()).rejects.toThrow(/^anu\.json is not a file Anu can open\.$/);
  await rm(join(root, 'Blink', 'anu.json'), { recursive: true });
  await writeFile(join(root, 'Blink', 'anu.json'), '{}', { mode: 0 });
  await expect(projects.open()).rejects.toThrow(/^You are not allowed to read this folder\.$/);
});

it('asks before replacing a file that is not ours', async () => {
  answers.save = join(root, 'Mine');
  await mkdir(answers.save);
  await writeFile(join(answers.save, 'circuit.json'), 'somebody’s own');
  expect(await projects.save(files, { name: 'Mine' })).toMatchObject({ ok: false, reason: 'cancelled' });
});

it('makes folder names that every system accepts', () => {
  expect(folderName('../../etc/passwd')).toBe('..-..-etc-passwd');
  expect(folderName('555: blink?')).toBe('555- blink-');
  expect(folderName(' ... ')).toBe('Untitled');
});

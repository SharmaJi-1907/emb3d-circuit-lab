import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Trust, type Place } from '../src/trust.ts';

let root: string;
let trust: Trust;
const again = (): Trust => new Trust(join(root, 'trusted.json'));
const at = (name: string, id = name): Place => ({ folder: join(root, name), id });
const project = async (name: string, id = name): Promise<Place> => {
  await mkdir(join(root, name), { recursive: true });
  return at(name, id);
};
/** What happens when the window opens a project and can show it. */
const open = async (place: Place, to = trust): Promise<string | undefined> => {
  await to.opened(place);
  await to.showing(place, false);
  return to.doubted();
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'anu-trust-'));
  trust = again();
});
afterEach(() => rm(root, { recursive: true, force: true }));

it('doubts a project that was not made here, until the user says yes, and remembers the answer', async () => {
  expect(await trust.doubted()).toBeUndefined();
  expect(await open(await project('From a friend'))).toBe('From a friend');
  await trust.trustIt();
  expect(await trust.doubted()).toBeUndefined();
  // The next time Anu runs.
  const later = again();
  expect(await open(at('From a friend'), later)).toBeUndefined();
  expect(await open(await project('Another'), later)).toBe('Another');
});

it('doubts a project from the moment it is read, before the window says that it shows it', async () => {
  await trust.opened(await project('Theirs'));
  expect(await trust.doubted()).toBe('Theirs');
});

it('goes on doubting the project in the window when another one could not be opened', async () => {
  await trust.savedAs(await project('Mine'));
  await open(await project('Theirs'));
  // The user's own, trusted folder is read, but the window cannot use it and keeps what it had.
  await trust.opened(at('Mine'));
  expect(await trust.doubted()).toBe('Theirs');
  await trust.showing(at('Theirs'), false);
  expect(await trust.doubted()).toBe('Theirs');
  // And the other way round: a stranger's folder that cannot be shown puts no doubt on the user's own project.
  await open(at('Mine'));
  await trust.opened(at('Theirs'));
  await trust.showing(at('Mine'), false);
  expect(await trust.doubted()).toBeUndefined();
});

it('doubts another project that was put into the folder of a trusted one', async () => {
  await open(await project('blink', 'first'));
  await trust.trustIt();
  expect(await open(at('blink', 'first'))).toBeUndefined();
  expect(await open(at('blink', 'second'))).toBe('blink');
  // A yes is for the project that is there now. The one before is asked about again.
  await trust.trustIt();
  expect(await open(at('blink', 'second'))).toBeUndefined();
  expect(await open(at('blink', 'first'))).toBe('blink');
});

it('trusts a project that the user saved here for the first time', async () => {
  await trust.savedAs(await project('Mine'));
  expect(await open(at('Mine'), again())).toBeUndefined();
});

it('trusts a new project of the user’s own, also right after looking at somebody else’s', async () => {
  await open(await project('Theirs'));
  await trust.showing(undefined, false);
  await trust.savedAs(await project('Mine'));
  expect(await trust.doubted()).toBeUndefined();
  expect(await open(at('Mine'), again())).toBeUndefined();
});

it('still doubts a copy of somebody else’s project, also one saved over a trusted project', async () => {
  await trust.savedAs(await project('Mine', 'same'));
  await open(await project('Theirs', 'same'));
  await trust.savedAs(await project('My copy', 'same'));
  expect(await trust.doubted()).toBe('My copy');
  expect(await open(at('My copy', 'same'), again())).toBe('My copy');
  await trust.savedAs(at('Mine', 'same'));
  expect(await trust.doubted()).toBe('Mine');
  expect(await open(at('Mine', 'same'), again())).toBe('Mine');
});

it('knows a folder by its real place, whichever way it was reached', async () => {
  await trust.savedAs(await project('Mine', 'x'));
  await symlink(join(root, 'Mine'), join(root, 'Shortcut'));
  expect(await open(at('Shortcut', 'x'))).toBeUndefined();
  // And the other way round: a link to a stranger's folder is not trusted for having a trusted name.
  await project('Theirs');
  await rm(join(root, 'Shortcut'));
  await symlink(join(root, 'Theirs'), join(root, 'Shortcut'));
  expect(await open(at('Shortcut', 'x'))).toBe('Theirs');
});

it('keeps doubting work that came back without its folder after a crash', async () => {
  await open(await project('Theirs'));
  await trust.rescued();
  // The window starts again, and so may all of Anu.
  const later = again();
  await later.showing(undefined, true);
  expect(await later.doubted()).toBe('Theirs');
  await later.savedAs(await project('Saved'));
  await later.forgotten();
  expect(await later.doubted()).toBe('Saved');
  // The user's own unsaved work, later on, is not doubted because of that.
  const afterwards = again();
  await afterwards.showing(undefined, true);
  expect(await afterwards.doubted()).toBeUndefined();
});

it('does not doubt the user’s own unsaved work that came back, nor a new project after thrown away work', async () => {
  await trust.rescued();
  await trust.showing(undefined, true);
  expect(await trust.doubted()).toBeUndefined();
  await open(await project('Theirs'));
  await trust.rescued();
  await trust.forgotten();
  await trust.showing(undefined, false);
  expect(await trust.doubted()).toBeUndefined();
});

it('trusts nothing when its list is damaged, and writes a good one again', async () => {
  const mine = await project('Mine');
  for (const damaged of ['{"projects": [', '[]', '{"projects":"all"}', '{"projects":[5,null,{"a":1},{"folder":"/"}]}', '', 'null']) {
    await writeFile(join(root, 'trusted.json'), damaged);
    const later = again();
    expect(await open(mine, later)).toBe('Mine');
    await later.trustIt();
    expect(JSON.parse(await readFile(join(root, 'trusted.json'), 'utf8'))).toMatchObject({ version: 1, projects: [mine] });
  }
  // Nobody knows any more where unsaved work came from.
  await writeFile(join(root, 'trusted.json'), '{"projects": [');
  const later = again();
  await later.showing(undefined, true);
  expect(await later.doubted()).toBe('Unsaved work');
  await later.trustIt();
  expect(await later.doubted()).toBeUndefined();
});

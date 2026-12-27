// What Windows does differently, tried on any computer: the paths follow the rules of Windows here.
import { describe, expect, it, vi } from 'vitest';
import { envFor, foldersOf, hider } from '../src/cli.ts';
import { issuesOf, type Where } from '../src/issues.ts';

vi.mock('node:path', async (load) => {
  const { win32 } = await load<typeof import('node:path')>();
  return { ...win32, default: win32 };
});

const folders = foldersOf('C:\\Users\\Ada\\AppData\\Local\\Anu', 'win32');
const files = { 'sketch.ino': 'void setup() {\n  int x = 1\n}\n', 'main.S': 'main:\n  oops\n' };
const where: Where = { folder: folders.sketch, sketch: new Map(Object.entries(files)), hide: hider(folders) };
const error = (file: string, message = "expected ';' before '}' token"): object => ({ success: false, builder_result: { diagnostics: [{ severity: 'ERROR', file, line: 3, column: 1, message }] } });

describe('on Windows', () => {
  it('keeps everything in the folder of Anu', () => {
    expect(folders.program).toBe('C:\\Users\\Ada\\AppData\\Local\\Anu\\bin\\arduino-cli.exe');
    for (const place of Object.values(folders)) expect(place).toMatch(/^C:\\Users\\Ada\\AppData\\Local\\Anu/);
    expect(envFor(folders, false, { arduino_directories_data: 'D:\\other' })).toMatchObject({ ARDUINO_DIRECTORIES_DATA: folders.data });
    expect(envFor(folders, false, { arduino_directories_data: 'D:\\other' })).not.toHaveProperty('arduino_directories_data');
  });

  it.each([
    ['backslashes', `${folders.sketch}\\sketch.ino`],
    ['slashes', `${folders.sketch.replaceAll('\\', '/')}/sketch.ino`],
    ['both', `${folders.sketch}/sketch.ino`],
    ['a small drive letter', `c${folders.sketch.slice(1)}\\sketch.ino`],
  ])('finds the file of a mistake in a path with %s', (_, path) => {
    expect(issuesOf({ ...error(path) }, where)).toMatchObject([{ level: 'error', file: 'sketch.ino', line: 3, column: 1 }]);
  });

  it('does not take a file on another drive, or above the sketch, for one of the sketch', () => {
    for (const path of ['D:\\sketch.ino', `${folders.sketch}\\..\\sketch.ino`]) expect(issuesOf({ ...error(path) }, where)[0]?.file).toBeNull();
  });

  it('finds the line of the assembler, after a path with a colon in it', () => {
    const result = { success: false, compiler_err: `${folders.sketch}\\main.S: Assembler messages:\r\n${folders.sketch}\\main.S:2: Error: unknown opcode \`oops'\r\n` };
    expect(issuesOf(result, where)).toMatchObject([{ level: 'error', file: 'main.S', line: 2, text: "unknown opcode `oops'" }]);
  });

  it('shows no real path, however it is written', () => {
    for (const [path, name] of [[`${folders.sketch}\\sketch.ino`, 'sketch.ino'], [`${folders.sketch.replaceAll('\\', '/')}/sketch.ino`, 'sketch.ino'], [`${folders.data}\\packages\\x.h`, 'packs\\packages\\x.h']] as const) {
      expect(where.hide(`${path}:3: error`)).toBe(`${name}:3: error`);
    }
  });
});

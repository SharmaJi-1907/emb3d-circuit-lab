import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, expect as quickExpect, test, type ElectronApplication, type Page } from '@playwright/test';

// On a busy computer Anu alone takes up to 25 seconds to start, and draws slowly without a graphics card.
const expect = quickExpect.configure({ timeout: 20_000 });
test.describe.configure({ timeout: 120_000 });

const appFolder = join(import.meta.dirname, '..');
let home: string;
let app: ElectronApplication;
let page: Page;
let errors: string[];

async function start(): Promise<void> {
  app = await _electron.launch({ args: [appFolder, `--user-data-dir=${join(home, 'data')}`] });
  page = await app.firstWindow();
  errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(String(error)));
  await expect(page.getByRole('application')).toHaveAttribute('data-view', /,/);
}

test.beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'anu-e2e-'));
  await mkdir(join(home, 'projects'));
  await start();
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await app.evaluate(({ app: electron }) => electron.exit(0)).catch(() => {});
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Answers the system's own file dialogs, which a test cannot click. */
const answerDialogs = (folder: string): Promise<void> =>
  app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, folder);

const command = (id: string) => page.locator(`[data-command="${id}"]:visible`).first();
const example = async (): Promise<void> => {
  await page.locator('.screens').getByRole('button', { name: 'Learn', exact: true }).click();
  await page.locator('[data-example="led"]').click();
  await expect(page.getByRole('application')).toHaveAccessibleName(/^Circuit with \d+ parts/);
};
const simulatorProcess = (): Promise<number | undefined> =>
  app.evaluate(({ app: electron }) => electron.getAppMetrics().find((p) => p.name === 'Anu simulator')?.pid);

test('the window is sandboxed and has nothing but our bridge', async () => {
  expect(await page.evaluate(() => ['require', 'process', 'module'].filter((name) => name in globalThis))).toEqual([]);
  expect(await page.evaluate(() => location.origin)).toBe('app://anu');
  // The internet and other files are out of reach.
  expect(await page.evaluate(() => fetch('https://example.com').then(() => 'reached', () => 'refused'))).toBe('refused');
  errors = errors.filter((text) => !text.includes('example.com'));
  // Asked from the system itself: the page's process may only make the few system calls that Chromium allows.
  const pid = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getOSProcessId());
  expect(await readFile(`/proc/${pid}/status`, 'utf8')).toMatch(/^Seccomp:\s+2$/m);
});

test('what was built has the licence of each package in it', async () => {
  const text = await readFile(join(appFolder, 'dist', 'licences.txt'), 'utf8');
  for (const name of ['three', '@codemirror/view', '@lezer/common', 'avr8js']) expect(text).toMatch(new RegExp(`^${name} [\\d.]+ \\(MIT\\)$`, 'm'));
  expect(text).toMatch(/^esp-flasher-stub [\d.]+ \(Apache-2\.0 OR MIT\)$/m);
  expect(text).toContain('Jean-loup Gailly and Mark Adler');
  expect(text.match(/Permission is hereby granted/g)!.length).toBeGreaterThan(8);
});

test('no name in the parts list is broken inside a word, though the scrollbar takes some room here', async () => {
  await expect(page.locator('.part').first()).toBeVisible();
  const broken = await page.locator('.part').evaluateAll((parts) =>
    parts.flatMap((part) => {
      const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (texts.nextNode()) {
        // Words, not the number of a chip: STM32F411CEU6 fits on no line.
        for (const word of (texts.currentNode.textContent ?? '').matchAll(/(?<![\p{L}\d])\p{L}+(?![\p{L}\d])/gu)) {
          const range = document.createRange();
          range.setStart(texts.currentNode, word.index);
          range.setEnd(texts.currentNode, word.index + word[0].length);
          if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) found.push(word[0]);
        }
      }
      return found;
    }),
  );
  expect(broken).toEqual([]);
});

test('the 3D boards are drawn, and a pin picked there is marked in the circuit', async () => {
  // The part of the window that draws in 3D is a file of its own, fetched when the screen opens.
  await page.locator('.screens').getByRole('button', { name: 'Library', exact: true }).click();
  const model = page.locator('.board-canvas');
  await expect(model).toHaveAttribute('data-drawn', /\d/, { timeout: 15_000 });
  await page.locator('.item[data-item="esp32-devkit-v1"]').click();
  await expect(model).toHaveAttribute('data-board', 'esp32-devkit-v1');
  await page.locator('.item[data-item="uno"]').click();
  await expect(model).toHaveAttribute('data-board', 'uno');
  await command('board-add').click();
  await page.locator('.board-info').getByRole('tab', { name: 'Pins', exact: true }).click();
  await page.locator('.board-table tr[data-pin="d5"]').click();
  await expect(page.locator('.board-info')).toContainText('Now, on UNO1 in the circuit');
  await command('board-circuit').click();
  await expect(page.getByRole('application')).toHaveAccessibleName('Circuit with 1 part and 0 wires');
});

for (const [what, signal] of [['is killed', 'SIGKILL'], ['hangs', 'SIGSTOP']] as const) {
  test(`an example runs, and the simulator comes back after it ${what}`, async () => {
    await example();
    await command('power').click();
    await expect(page.locator('.legend')).toBeVisible();
    const first = await simulatorProcess();
    expect(first).toBeDefined();
    process.kill(first!, signal);
    await expect.poll(simulatorProcess, { timeout: 12_000 }).not.toBe(first);
    await expect.poll(simulatorProcess).toBeDefined();
    // Live again: the simulated time goes on.
    const time = page.getByLabel('Simulated time');
    const before = await time.textContent();
    await expect(time).not.toHaveText(before!);
  });
}

test('saves a folder, notices an outside change, and opens it again', async () => {
  const folder = join(home, 'projects', 'My lamp');
  await answerDialogs(folder);
  await example();
  await page.keyboard.press('Control+s');
  await expect(page.locator('.project-name')).toHaveText('My lamp');
  await expect(page.locator('.message')).toHaveText('Saved in “My lamp”.');
  expect(JSON.parse(await readFile(join(folder, 'anu.json'), 'utf8'))).toMatchObject({ format: 'anu-project', name: 'My lamp' });
  // Another program changes it.
  await writeFile(join(folder, 'circuit.json'), 'theirs');
  await page.keyboard.press('Control+s');
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(await readFile(join(folder, 'circuit.json'), 'utf8')).toBe('theirs');
  await page.keyboard.press('Control+s');
  await page.getByRole('button', { name: 'Replace it with mine' }).click();
  await expect.poll(() => readFile(join(folder, 'circuit.json'), 'utf8')).toContain('battery');
  const name = await page.getByRole('application').getAttribute('aria-label');
  await app.close();
  await start();
  await answerDialogs(folder);
  await page.keyboard.press('Control+o');
  await expect(page.getByRole('application')).toHaveAccessibleName(name!);
  await expect(page.locator('.project-name')).toHaveText('My lamp');
});

test('work survives when Anu is killed', async () => {
  await example();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('r');
  await expect(page.locator('.unsaved')).toHaveText('● Not saved');
  await expect.poll(() => readFile(join(home, 'data', 'unsaved', '.anu', 'autosave.json'), 'utf8').catch(() => ''), { timeout: 10_000 }).toContain('battery');
  app.process().kill('SIGKILL');
  await start();
  await page.getByRole('button', { name: 'Yes, bring it back' }).click();
  await expect(page.getByRole('application')).toHaveAccessibleName(/^Circuit with \d+ parts/);
});

test('closing asks about unsaved work', async () => {
  await example();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('r');
  const close = (): Promise<void> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
  await close();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.unsaved')).toHaveText('● Not saved');
  await close();
  const gone = app.waitForEvent('close');
  // Anu can be gone before the click is reported back. Without the button it would never close, and this would fail.
  await page.getByRole('button', { name: 'Don’t save' }).click().catch(() => {});
  await gone;
});

test('the code tools answer through the bridge, checked, and without a real path', async () => {
  const bridge = (): Promise<unknown[]> =>
    page.evaluate(async () => {
      const { code } = window.anuBridge;
      return [
        await code.tools(),
        await code.packs(),
        await code.ports(),
        await code.build({ '../outside.ino': 'x' }, 'arduino:avr:uno'),
        await code.build({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' }, '--not-a-board'),
        await code.upload('made-up', 'arduino:avr:uno', '/dev/sda'),
        await code.openSerial('../../etc/passwd', 9600),
        await code.examine(null, 'arduino:avr:uno'),
      ];
    });
  const [tools, packs, ports, badSketch, badBoard, upload, serial, findings] = await bridge();
  // Nothing was ever downloaded into this fresh data folder, so the pack is offered and not installed.
  expect(tools === null || typeof (tools as { version: string }).version === 'string').toBe(true);
  expect(packs).toContainEqual(expect.objectContaining({ id: 'arduino:avr', installed: null }));
  expect(Array.isArray(ports)).toBe(true);
  expect(badSketch).toMatchObject({ ok: false, reason: 'failed' });
  expect(badBoard).toMatchObject({ ok: false, reason: 'failed' });
  expect(upload).toMatchObject({ ok: false });
  expect(serial).toMatchObject({ ok: false });
  expect((findings as { check: string }[]).map((f) => f.check)).toEqual(['cable', 'permission', 'busy', 'chip', 'board', 'wiring']);
  expect(JSON.stringify([tools, packs, ports, badSketch, badBoard, upload, serial, findings])).not.toContain(home);
  // Nothing was downloaded by any of it.
  await expect(readFile(join(home, 'data', 'code', 'data', 'package_index.json'))).rejects.toThrow();
});

test('asks before the first build of a project from somewhere else, in a dialog of its own', async () => {
  const folder = join(home, 'projects', 'From a friend');
  await mkdir(join(folder, 'sketch'), { recursive: true });
  await writeFile(join(folder, 'anu.json'), '{"format":"anu-project","formatVersion":1,"minReaderVersion":1,"id":"friend1","name":"From a friend"}\n');
  await writeFile(join(folder, 'circuit.json'), '{"formatVersion":1,"minReaderVersion":1,"parts":[],"wires":[],"junctions":[],"probes":[]}\n');
  await writeFile(join(folder, 'sketch', 'sketch.ino'), 'void setup() {}\nvoid loop() {}\n');
  await answerDialogs(folder);
  /** Answers the question as the user would, and writes down what was asked. */
  const willAnswer = (button: number): Promise<void> =>
    app.evaluate(({ dialog }, response) => {
      const asked = ((globalThis as { asked?: string[] }).asked ??= []);
      dialog.showMessageBox = ((_window: unknown, options: { message: string }) => {
        asked.push(options.message);
        return Promise.resolve({ response, checkboxChecked: false });
      }) as typeof dialog.showMessageBox;
    }, button);
  const asked = (): Promise<string[]> => app.evaluate(() => (globalThis as { asked?: string[] }).asked ?? []);
  const build = (): Promise<{ ok: boolean; reason?: string }> =>
    page.evaluate(async () => {
      const opened = (globalThis as { opened?: Record<string, string> }).opened!;
      return window.anuBridge.code.build({ 'sketch.ino': opened['sketch/sketch.ino']! }, 'arduino:avr:uno');
    });

  const opened = await page.evaluate(async () => {
    const project = (await window.anuBridge.open())!;
    (globalThis as { opened?: Record<string, string> }).opened = { ...project.files };
    return project;
  });
  expect(opened.folder).toBe('From a friend');
  expect(Object.keys(opened.files).sort()).toEqual(['anu.json', 'circuit.json', 'sketch/sketch.ino']);
  expect(JSON.stringify(opened)).not.toContain(home);

  await willAnswer(0);
  expect(await build()).toMatchObject({ ok: false, reason: 'stopped' });
  expect(await asked()).toEqual(['Do you trust the people who made “From a friend”?']);
  // Said yes: now it is built, or the tools or the pack are missing on this computer. It is not asked again.
  await willAnswer(1);
  expect((await build()).reason).not.toBe('stopped');
  expect((await build()).reason).not.toBe('stopped');
  expect(await asked()).toHaveLength(2);
  expect(JSON.parse(await readFile(join(home, 'data', 'trusted.json'), 'utf8'))).toEqual({ version: 1, projects: [{ folder, id: 'friend1' }] });
});

test('somebody else’s project is still asked about after a project of the user’s own could not be opened', async () => {
  const [mine, theirs] = [join(home, 'projects', 'My own'), join(home, 'projects', 'From a friend')];
  await answerDialogs(mine);
  await example();
  await page.keyboard.press('Control+s');
  // Said when all is written. Before that, the save could still mend what is damaged here.
  await expect(page.locator('.message')).toHaveText('Saved in “My own”.');
  await writeFile(join(mine, 'circuit.json'), '{ not json');
  await mkdir(join(theirs, 'sketch'), { recursive: true });
  await writeFile(join(theirs, 'anu.json'), '{"format":"anu-project","formatVersion":1,"minReaderVersion":1,"id":"friend1","name":"From a friend"}\n');
  await writeFile(join(theirs, 'circuit.json'), '{"formatVersion":1,"minReaderVersion":1,"parts":[],"wires":[],"junctions":[],"probes":[]}\n');
  await writeFile(join(theirs, 'sketch', 'sketch.ino'), 'void setup() {}\nvoid loop() {}\n');
  await answerDialogs(theirs);
  await page.keyboard.press('Control+o');
  await expect(page.locator('.project-name')).toHaveText('From a friend');
  await answerDialogs(mine);
  const refused = page.getByRole('dialog', { name: 'This project cannot be opened' });
  // An Open that comes while the one before is just ending is taken for the same one.
  await expect(async () => {
    await page.keyboard.press('Control+o');
    await expect(refused).toBeVisible({ timeout: 1000 });
  }).toPass();
  await refused.getByRole('button').first().click();
  await expect(page.locator('.project-name')).toHaveText('From a friend');
  // The user says no, so nothing is built.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = ((_window: unknown, options: { message: string }) => {
      (globalThis as { asked?: string }).asked = options.message;
      return Promise.resolve({ response: 0, checkboxChecked: false });
    }) as typeof dialog.showMessageBox;
  });
  await page.getByRole('button', { name: 'Code', exact: true }).click();
  await page.keyboard.press('Control+b');
  await expect(page.locator('.verdict').first()).toHaveText('Stopped');
  expect(await app.evaluate(() => (globalThis as { asked?: string }).asked)).toBe('Do you trust the people who made “From a friend”?');
});

test('Run at the top starts a Python program without a build, and without a visit to the Code screen', async () => {
  await page.locator('.screens').getByRole('button', { name: 'Learn', exact: true }).click();
  await page.locator('[data-example="pico-blink"]').click();
  await command('power').click();
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('.screens').getByRole('button', { name: 'Code', exact: true }).click();
  await expect(page.locator('.results .running')).toContainText('Running on PICO1 in the circuit.', { timeout: 30_000 });
  await expect(page.locator('.cm-content')).toContainText('led.toggle()');
});

/** A folder of arduino-cli with the arduino:avr pack in it, as in packages/build/test. */
const packs = process.env.ANU_TEST_ARDUINO_DATA;

test('code is built, runs on the board in the circuit, and is saved with the project', async () => {
  test.skip(!packs, 'set ANU_TEST_ARDUINO_DATA to a folder that holds the arduino:avr pack');
  test.setTimeout(180_000);
  await mkdir(join(home, 'data', 'code'), { recursive: true });
  await symlink(packs!, join(home, 'data', 'code', 'data'));

  await page.locator('.screens').getByRole('button', { name: 'Learn', exact: true }).click();
  await page.locator('[data-example="uno-knob"]').click();
  // Run at the top builds the program and starts it. The Code screen was never opened.
  await command('power').click();
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'true', { timeout: 60_000 });
  await page.locator('.screens').getByRole('button', { name: 'Code' }).click();
  await expect(page.locator('.results .running')).toContainText('Running on UNO1 in the circuit.', { timeout: 60_000 });
  // The knob stands at 30 %: about 307 of 1023.
  await expect(page.locator('.serial-out')).toContainText(/\b30\d\b/);

  await page.locator('.screens').getByRole('button', { name: 'Design', exact: true }).click();
  const time = page.getByLabel('Simulated time');
  const seconds = async (): Promise<number> => Number.parseFloat((await time.textContent())!);
  /** How fast the circuit's time goes, over one second. */
  const speed = async (): Promise<number> => {
    const [from, start] = [await seconds(), Date.now()];
    await page.waitForTimeout(1000);
    return ((await seconds()) - from) / ((Date.now() - start) / 1000);
  };
  // Real time, once the simulator is warm: that takes up to about 5 s on a busy computer (docs/tracking/EXPERIMENTS.md).
  await expect.poll(speed, { timeout: 20_000 }).toBeGreaterThan(0.95);
  await page.screenshot({ path: 'test-results/shots/desktop-knob.png' });

  const folder = join(home, 'projects', 'Knob');
  await answerDialogs(folder);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.project-name')).toHaveText('Knob');
  expect(await readFile(join(folder, 'sketch', 'sketch.ino'), 'utf8')).toContain('analogRead');
});

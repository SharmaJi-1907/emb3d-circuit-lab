import type { Page } from '@playwright/test';
import type { BrowserHost } from '../src/browser-host.ts';
import { BLINKING, expect, test } from './lab.ts';

declare global {
  interface Window {
    anuHost: BrowserHost;
  }
}

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });

test('the editor works under the strict page rules, and is only fetched when the Code screen opens', async ({ lab, page }) => {
  const scripts = (): Promise<string[]> => page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.endsWith('.js')));
  const before = await scripts();
  const answer = await page.request.get(page.url());
  expect(answer.headers()['content-security-policy']).toContain("style-src 'self'");
  expect(answer.headers()['content-security-policy']).not.toContain('unsafe');
  await page.evaluate(() => {
    (window as { broken?: string[] }).broken = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as { broken?: string[] }).broken!.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await lab.openCode();
  const fetched = (await scripts()).filter((s) => !before.includes(s));
  expect(fetched.length).toBeGreaterThan(0);
  expect(fetched.join()).toMatch(/code-mirror/);

  // Colours, line numbers and the starting sketch are there, and no <style> element was needed for them.
  await expect(lab.code).toContainText('digitalWrite(LED_BUILTIN, HIGH);');
  await expect(page.locator('.cm-lineNumbers .cm-gutterElement').nth(3)).toHaveText('3');
  const look = await page.locator('.code-editor').evaluate((host) => {
    const root = host.shadowRoot!;
    const colourOf = (text: string): string => getComputedStyle([...root.querySelectorAll('.cm-line span')].find((s) => s.textContent === text)!).color;
    return { sheets: root.adoptedStyleSheets.length, styles: document.querySelectorAll('style').length + root.querySelectorAll('style').length, keyword: colourOf('void'), plain: getComputedStyle(root.querySelector('.cm-content')!).color };
  });
  expect(look.sheets).toBeGreaterThan(0);
  expect(look.styles).toBe(0);
  expect(look.keyword).not.toBe(look.plain);

  // Typing, completion of an Arduino name, search, and a bracket that closes itself.
  await lab.code.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('digitalR');
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('reads HIGH or LOW from a pin');
  // The list takes no key for its first 75 ms, so that nobody accepts a word by accident. Once that time has passed it has passed.
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.keyboard.type('(');
  await expect(lab.code).toContainText('digitalRead()');
  await page.keyboard.press('Control+f');
  // The search field takes typed letters (it listens to the keys, not to a filled-in value).
  await page.locator('.cm-search [name=search]').pressSequentially('delay');
  await expect(page.locator('.cm-searchMatch')).toHaveCount(2);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window as { broken?: string[] }).broken)).toEqual([]);
  await shot(page, 'code-editor');
});

const dialog = (page: Page) => page.getByRole('dialog');
const verdict = (page: Page) => page.locator('.results .verdict').first();
const running = (page: Page) => page.locator('.running');
const serialOut = (page: Page) => page.locator('.serial-out');
/** Changes how the stand-in for the build tools behaves. */
const pretend = (page: Page, mood: object): Promise<void> => page.evaluate((m) => window.anuHost.code.pretend(m), mood);

const BROKEN = `void setup() {
  pinMode(13, OUTPUT)
}

void loop() {
  digitalWrite(13, HIGH);
  delay(200);
}
`;
const TALKS = `void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(A0));
  Serial.read();
  delay(100);
}
`;

test('Build lists a mistake in plain words with the compiler’s own text; a click goes to its line, and a clean build shows the memory', async ({ lab, page }) => {
  await lab.openCode();
  await expect(verdict(page)).toHaveText('Not built yet');
  await lab.writeCode(BROKEN);
  await lab.command('build').click();
  await expect(verdict(page)).toHaveText('1 mistake to fix');
  await expect(verdict(page)).toHaveAttribute('data-look', 'bad');
  const problem = page.locator('.problems li');
  await expect(problem).toHaveCount(1);
  await expect(problem).toContainText('Mistake: sketch.ino, line 3');
  await expect(problem).toContainText('A line is not finished. Put a semicolon ; at its end.');
  await expect(problem.locator('code')).toHaveText("expected ';' before '}'");
  // Marked in the margin and under the place itself.
  await expect(page.locator('.cm-lint-marker-error')).toHaveCount(1);
  await shot(page, 'code-problem');

  // Somewhere else first, then the click brings the cursor to the line, in the editor.
  await page.keyboard.press('Control+Home');
  await problem.getByRole('button').click();
  await expect(page.locator('.cm-lineNumbers .cm-activeLineGutter')).toHaveText('3');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.type(';');
  // What is listed is about the code as it was.
  await expect(verdict(page)).toHaveText('The code has changed');
  await page.keyboard.press('Control+b');
  await expect(verdict(page)).toHaveText('Built. No problems found');
  await expect(verdict(page)).toHaveAttribute('data-look', 'good');
  await expect(page.locator('.problems')).toHaveCount(0);
  await expect(page.locator('.cm-lint-marker-error')).toHaveCount(0);
  const bars = page.getByRole('meter');
  await expect(bars).toHaveCount(2);
  await expect(page.locator('.use').first()).toContainText(/Program memory.*\d+ of 32,256 bytes \(\d+%\)/);
  await expect(page.locator('.use').last()).toContainText(/Memory for variables.*\d+ of 2,048 bytes/);
  expect(Number(await bars.first().getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  await shot(page, 'code-built');
});

test('a warning does not stop the build, and is listed as a warning', async ({ lab, page }) => {
  await lab.openCode();
  await lab.writeCode(`#warning check the pin\nvoid setup() {}\nvoid loop() {}\n`);
  await page.keyboard.press('Control+b');
  await expect(verdict(page)).toHaveText('Built, with 1 warning');
  await expect(verdict(page)).toHaveAttribute('data-look', 'warn');
  await expect(page.locator('.problems li')).toContainText('Warning: sketch.ino, line 1');
  await expect(page.locator('.cm-lint-marker-warning')).toHaveCount(1);
  await expect(page.getByRole('meter')).toHaveCount(2);
});

test('Run offers to add a board, puts the program on it and switches the power on; the board shows its light and the name of its program', async ({ lab, page }) => {
  await lab.openCode();
  await lab.command('run').click();
  await expect(dialog(page)).toContainText('The circuit has no Arduino Uno');
  await dialog(page).getByRole('button', { name: 'Add it and run' }).click();
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  // The starting sketch blinks the light of the board.
  await expect.poll(() => running(page).textContent(), BLINKING).toContain('Its L light is on.');
  await expect.poll(() => running(page).textContent(), BLINKING).toContain('Its L light is off.');
  await expect(page.locator('#code-board')).toHaveValue('arduino:avr:uno');
  await expect(page.locator('#code-board option:checked')).toHaveText('Arduino Uno (in the circuit)');
  await shot(page, 'code-running');

  await running(page).getByRole('button', { name: 'Show the circuit' }).click();
  await lab.counts(1, 0);
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'true');
  // The board is in sight, with the word Program and the project's name in its middle, and its light goes on and off.
  expect(await lab.ink([-2, -8], [2, -6.4])).toBeGreaterThan(40);
  const light = async (): Promise<number> => (await lab.paint([3.4, -9.3]))[3]!;
  await expect.poll(light, BLINKING).toBeGreaterThan(100);
  // Dark again: only the faint mark of a picked part is left there.
  await expect.poll(light, BLINKING).toBeLessThan(60);
  await shot(page, 'circuit-board-running');

  // Stopped from the Code screen with its own key. The program stays on the board.
  await lab.screen('Code').click();
  await page.keyboard.press('Shift+F5');
  await expect(running(page)).toHaveText(/The program is on UNO1\. The power is off\./);
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1');
  await expect(dialog(page)).toHaveCount(0);
});

test('Run at the top builds and starts the program although the Code screen was never opened, and tells what is in its way', async ({ lab, page }) => {
  const power = page.getByRole('switch', { name: 'Power' });
  const said = page.locator('.message');
  await lab.example('uno-blink');
  // Without the tools: nothing starts, the size is told, and the button leads to them.
  await pretend(page, { tools: false });
  await lab.command('power').click();
  await expect(said).toContainText('The build tools are not on this computer yet (about 32 MB).');
  await expect(power).toHaveAttribute('aria-checked', 'false');
  await shot(page, 'run-without-tools');
  await said.getByRole('button', { name: 'Get the tools' }).click();
  await expect(dialog(page)).toContainText('Get the build tools?');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();

  await page.reload();
  await lab.example('uno-blink');
  await lab.command('power').click();
  await expect(power).toHaveAttribute('aria-checked', 'true');
  await lab.openCode();
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  await expect(verdict(page)).toHaveText('Built. No problems found');

  // A mistake: the power stays off, and the button leads to the line.
  await page.keyboard.press('Shift+F5');
  await lab.writeCode('void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {}\n');
  await lab.screen('Circuit').click();
  await lab.command('power').click();
  await expect(said).toContainText('The program has a mistake in sketch.ino, line 3.');
  await expect(power).toHaveAttribute('aria-checked', 'false');
  await said.getByRole('button', { name: 'Show the mistake' }).click();
  await expect(page.locator('.cm-lineNumbers .cm-activeLineGutter')).toHaveText('3');
});

test('the board has no program name before Run, and loses it when the board is deleted', async ({ lab, page }) => {
  await lab.place('arduino-uno', [0, 0]);
  await lab.counts(1, 0);
  const name = (): Promise<number> => lab.ink([-2, -8], [2, -6.4]);
  expect(await name()).toBe(0);
  await lab.openCode();
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1');
  await lab.screen('Circuit').click();
  await expect.poll(name).toBeGreaterThan(40);
  await lab.command('undo').click();
  await lab.counts(0, 0);
  await lab.command('redo').click();
  await lab.counts(1, 0);
  // The board that came back is a new, empty one.
  await expect.poll(name).toBe(0);
});

test('the serial monitor shows what the virtual board prints, takes text for it, pauses, clears and plots', async ({ lab, page }) => {
  await lab.place('arduino-uno', [0, 0]);
  await lab.openCode();
  await expect(page.locator('.serial-empty')).toContainText('Nothing printed yet.');
  await lab.writeCode(TALKS);
  await page.keyboard.press('F5');
  await expect(page.locator('#serial-from option:checked')).toHaveText('Virtual board UNO1');
  await expect(page.locator('#serial-speed')).toBeDisabled();
  await expect(serialOut(page)).toContainText(/\d+\n\d+\n\d+/);

  // Text for the program, with the line ending that is chosen.
  await page.getByLabel('Text to send to the board').fill('hello');
  await page.getByLabel('What is sent after the text').selectOption({ label: 'No line ending' });
  await page.getByLabel('Text to send to the board').press('Enter');
  await expect(serialOut(page)).toContainText('You typed: hello');
  await expect(page.getByLabel('Text to send to the board')).toHaveValue('');
  await expect(page.getByLabel('Text to send to the board')).toBeFocused();

  // Paused: the text stands still, and the lines that come in are counted.
  await page.locator('[data-serial=pause]').click();
  const held = await serialOut(page).textContent();
  await expect(page.locator('.serial-note')).toHaveText(/^Paused\. [1-9]\d* new lines? waiting\.$/);
  expect(await serialOut(page).textContent()).toBe(held);
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(page.locator('.serial-note')).toHaveText('');
  await expect(serialOut(page)).not.toHaveText(held!);

  await page.locator('[data-serial=clear]').click();
  await expect(serialOut(page)).not.toContainText('You typed');

  // The plotter draws the numbers and says what the newest one is.
  await page.locator('[data-serial=plot]').click();
  await expect(page.locator('[data-serial=plot]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.plot-screen')).toBeVisible();
  await expect(serialOut(page)).toBeHidden();
  await expect(page.locator('.plot-legend')).toContainText(/\d/);
  await shot(page, 'code-plot');
  // Power off: nothing more arrives.
  await page.keyboard.press('Shift+F5');
  const legend = await page.locator('.plot-legend').textContent();
  await page.locator('[data-serial=plot]').click();
  await expect(running(page)).toContainText('The power is off.');
  // A line that was on its way may still come in. After that the text stands still for longer than the program takes for three lines.
  await expect(async () => {
    const text = await serialOut(page).textContent();
    await page.waitForTimeout(300);
    expect(await serialOut(page).textContent()).toBe(text);
  }).toPass();
  expect(legend).toBeTruthy();
});

test('a new Run starts with an empty serial monitor: the words of the program before are not taken for its own', async ({ lab, page }) => {
  await lab.place('arduino-uno', [0, 0]);
  await lab.openCode();
  await lab.writeCode(TALKS);
  await page.keyboard.press('F5');
  await expect(serialOut(page)).toContainText(/\d+\n\d+/);
  await page.getByLabel('Text to send to the board').fill('hello');
  await page.getByLabel('Text to send to the board').press('Enter');
  await expect(serialOut(page)).toContainText('You typed: hello');
  await page.keyboard.press('F5');
  await expect(serialOut(page)).not.toContainText('You typed');
  await expect(serialOut(page)).toContainText(/\d+\n\d+/);
  await expect(serialOut(page)).not.toContainText('You typed');
});

test('code files: add, rename and delete a tab; each is one undo step, and the first file stays', async ({ lab, page }) => {
  await lab.openCode();
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['sketch.ino']);
  await expect(lab.command('file-rename')).toHaveAttribute('aria-disabled', 'true');
  await expect(lab.command('file-delete')).toHaveAttribute('aria-disabled', 'true');

  await lab.command('file-new').click();
  await dialog(page).getByRole('textbox').fill('pins.h');
  await dialog(page).getByRole('button', { name: 'Add' }).click();
  await expect(tabs).toHaveText(['sketch.ino', 'pins.h']);
  await expect(page.getByRole('tab', { name: 'pins.h' })).toHaveAttribute('aria-selected', 'true');
  await expect(lab.code).toContainText('#pragma once');
  await expect(lab.code).toBeFocused();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('const int LED = 13;');

  // A name that cannot be a code file is refused with words.
  await lab.command('file-rename').click();
  await dialog(page).getByRole('textbox').fill('notes.txt');
  await dialog(page).getByRole('button', { name: 'Rename' }).click();
  await expect(page.locator('.message')).toContainText(/\.ino|\.h/);
  await expect(tabs).toHaveText(['sketch.ino', 'pins.h']);

  await lab.command('file-rename').click();
  await dialog(page).getByRole('textbox').fill('board.h');
  await dialog(page).getByRole('button', { name: 'Rename' }).click();
  await expect(tabs).toHaveText(['sketch.ino', 'board.h']);
  await expect(lab.code).toContainText('const int LED = 13;');

  // The arrow keys walk through the tabs.
  await page.getByRole('tab', { name: 'board.h' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'sketch.ino' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'sketch.ino' })).toBeFocused();
  await expect(lab.code).toContainText('LED_BUILTIN');
  await page.keyboard.press('ArrowRight');
  await expect(lab.code).toContainText('const int LED = 13;');

  await lab.command('file-delete').click();
  await expect(tabs).toHaveText(['sketch.ino']);
  await expect(page.locator('.message')).toContainText('board.h was deleted. Undo brings it back.');
  await lab.command('undo').click();
  await expect(tabs).toHaveText(['sketch.ino', 'board.h']);
  await page.getByRole('tab', { name: 'board.h' }).click();
  await expect(lab.code).toContainText('const int LED = 13;');
  await shot(page, 'code-tabs');
});

test('Ctrl+Z in the editor undoes code and never the circuit; the Undo button undoes the typing as one step', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.counts(1, 0);
  await lab.openCode();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('int a = 1;');
  await page.keyboard.press('Enter');
  await page.keyboard.type('int b = 2;');
  await expect(lab.code).toContainText('int b = 2;');

  // The editor's own undo, as often as anybody likes: the resistor stays.
  for (let i = 0; i < 12; i++) await page.keyboard.press('Control+z');
  await expect(lab.code).not.toContainText('int a');
  await expect(lab.code).toContainText('LED_BUILTIN');
  await lab.screen('Circuit').click();
  await lab.counts(1, 0);

  // Typed again, and undone with the button: all of it goes in one step, and the next step is the resistor.
  await lab.openCode();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('int c = 3;');
  await expect(lab.code).toContainText('int c = 3;');
  await lab.command('undo').click();
  await expect(lab.code).not.toContainText('int c');
  await lab.command('redo').click();
  await expect(lab.code).toContainText('int c = 3;');

  // From the Circuit screen the same step is undone, and the window says where it happened.
  await lab.screen('Circuit').click();
  await lab.canvas.focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.message')).toContainText('on the Code screen');
  await lab.counts(1, 0);
  await lab.screen('Code').click();
  await expect(lab.code).not.toContainText('int c');
});

test('the keys of the circuit do nothing on the Code screen, and the Code keys nothing on the circuit', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.click([0, 0]);
  await lab.openCode();
  // Left the editor with Esc and Tab, as its label says. Delete, R and P belong to the circuit.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(lab.code).not.toBeFocused();
  await page.locator('.results').click();
  for (const key of ['Delete', 'r', 'p', 'w']) await page.keyboard.press(key);
  await lab.screen('Circuit').click();
  await lab.counts(1, 0);
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'false');
  await expect(lab.canvas).toHaveAttribute('data-mode', 'idle');
  await page.keyboard.press('F5');
  await page.keyboard.press('Control+b');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'false');
});

test('saving and the safety copy both hold the code', async ({ lab, page }) => {
  await lab.openCode();
  await lab.writeCode(TALKS);
  await expect(page.locator('.unsaved')).toHaveText('● Not saved');
  // The safety copy, a few seconds after the last key.
  await expect.poll(() => page.evaluate(() => Object.entries(localStorage).some(([key, value]) => key.startsWith('anu:autosave:') && value.includes('analogRead(A0)'))), { timeout: 10_000 }).toBe(true);
  await page.reload();
  await expect(dialog(page)).toContainText('Do you want that work back?');
  await dialog(page).getByRole('button', { name: 'Yes, bring it back' }).click();
  await lab.openCode();
  await expect(lab.code).toContainText('Serial.println(analogRead(A0));');

  await lab.command('save').click();
  await dialog(page).getByLabel('Name').fill('Talker');
  await dialog(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.unsaved')).toHaveText('');
  await lab.command('new').click();
  await expect(lab.code).toContainText('LED_BUILTIN');
  await lab.command('open').click();
  await dialog(page).getByRole('button', { name: 'Talker' }).click();
  await expect(lab.code).toContainText('Serial.println(analogRead(A0));');
  // Looking at the code of a saved project changes nothing in it.
  await expect(page.locator('.unsaved')).toHaveText('');
});

test('without the build tools, Build says so and offers to get them, with their size', async ({ lab, page }) => {
  await pretend(page, { tools: false });
  await lab.openCode();
  await page.keyboard.press('Control+b');
  await expect(verdict(page)).toHaveText('The build tools are missing');
  const get = page.locator('[data-get=tools]');
  await expect(get).toHaveText('Get the build tools (about 32 MB)');

  // Offline: a clear reason, and nothing breaks.
  await pretend(page, { online: false });
  await get.click();
  await expect(dialog(page)).toContainText('about 32 MB');
  await dialog(page).getByRole('button', { name: 'Download' }).click();
  await expect(page.locator('.results [role=alert]')).toContainText('not connected to the internet');

  await pretend(page, { online: true });
  await get.click();
  await dialog(page).getByRole('button', { name: 'Download' }).click();
  await expect(verdict(page)).toHaveText('Getting the build tools…');
  await expect(page.locator('.results progress')).toBeVisible();
  // With the tools there, the build that was asked for is done.
  await expect(verdict(page)).toHaveText('Built. No problems found');
});

test('board packs and libraries: sizes before the download, install and remove with progress, and a clear word when offline', async ({ lab, page }) => {
  await lab.openCode();
  await lab.command('packs').click();
  const esp = dialog(page).locator('[data-pack="esp32:esp32"]');
  await expect(dialog(page).locator('[data-pack="arduino:avr"]')).toContainText('Installed, version 1.8.8');
  await expect(esp).toContainText('Not installed');
  await expect(esp).toContainText('1.7 GB to download');
  await expect(esp).toContainText('Made by Espressif, not by Arduino.');
  await expect(dialog(page).locator('[data-pack="STMicroelectronics:stm32"]')).toContainText('Size not known');
  await shot(page, 'code-packs');

  await pretend(page, { online: false });
  await esp.getByRole('button', { name: 'Install ESP32 boards' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('not connected to the internet');
  await expect(esp).toContainText('Not installed');

  await pretend(page, { online: true, pace: 600 });
  await esp.getByRole('button', { name: 'Install ESP32 boards' }).click();
  await expect(dialog(page).getByRole('status')).toContainText(/Downloading ESP32 boards… \d+%/);
  await expect(dialog(page).locator('progress')).toBeVisible();
  await expect(esp).toContainText('Installed, version 3.3.12', { timeout: 20_000 });
  await expect(dialog(page).getByRole('status')).toBeHidden();

  // The board of the new pack can be chosen, among those that only run as a real board.
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#code-board optgroup[label="Real boards only"]')).toContainText('ESP32-S3 Dev Module');
  await lab.command('packs').click();

  // Removing asks first, because it costs a download to get it back.
  await esp.getByRole('button', { name: 'Remove ESP32 boards' }).click();
  await expect(page.getByRole('dialog').last()).toContainText('has to be downloaded again (1.7 GB)');
  await page.getByRole('dialog').last().getByRole('button', { name: 'Remove' }).click();
  await expect(esp).toContainText('Not installed');

  // Closing the dialog while something is fetched asks first, and never leaves a download that nobody sees.
  await pretend(page, { pace: 400 });
  await esp.getByRole('button', { name: 'Install ESP32 boards' }).click();
  await expect(dialog(page).first().getByRole('status')).toContainText('%');
  await page.keyboard.press('Escape');
  const question = page.getByRole('dialog', { name: 'Stop the download?' });
  await question.getByRole('button', { name: 'Go on' }).click();
  await expect(dialog(page).getByRole('status')).toContainText('%');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await question.getByRole('button', { name: 'Stop it and close' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await lab.command('packs').click();
  await expect(esp).toContainText('Not installed');
  await expect(dialog(page).getByRole('status')).toBeHidden();

  // A download can be stopped.
  await pretend(page, { pace: 400 });
  await esp.getByRole('button', { name: 'Install ESP32 boards' }).click();
  await dialog(page).getByRole('button', { name: 'Stop' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Stopped. Nothing was installed.');
  await expect(esp).toContainText('Not installed');

  // Libraries: found by a word, installed, and then listed without searching.
  await pretend(page, { pace: 60 });
  await dialog(page).locator('[data-tab=libraries]').click();
  await expect(dialog(page)).toContainText('No library is installed yet.');
  await dialog(page).getByLabel('Search libraries').fill('servo');
  const servo = dialog(page).locator('[data-library="Servo"]');
  await expect(servo).toContainText('Turns a servo motor to an angle.');
  await expect(dialog(page).locator('[data-library]')).toHaveCount(1);
  await servo.getByRole('button', { name: 'Install Servo' }).click();
  await expect(servo).toContainText('Installed, version 1.2.2');
  await dialog(page).getByLabel('Search libraries').fill('');
  await expect(dialog(page)).toContainText('Installed libraries.');
  await servo.getByRole('button', { name: 'Remove Servo' }).click();
  await expect(dialog(page)).toContainText('No library is installed yet.');
  await dialog(page).getByLabel('Search libraries').fill('zzz');
  await expect(dialog(page)).toContainText('No library has that name.');
});

test('a board whose pack is missing cannot be built for, and Build leads to the packs', async ({ lab, page }) => {
  await page.evaluate(() => localStorage.setItem('anu:code', JSON.stringify({ packs: [], libraries: [] })));
  await page.reload();
  await lab.openCode();
  await page.keyboard.press('Control+b');
  await expect(verdict(page)).toHaveText('A board pack is missing');
  await page.locator('[data-get=pack]').click();
  await expect(dialog(page).locator('[data-pack="arduino:avr"]')).toContainText('48 MB to download');
});

test('Upload to a real board: a port is chosen, the result is said, and the connection check lists what it found in order', async ({ lab, page }) => {
  await lab.openCode();
  const upload = lab.command('upload');
  // No board plugged in: Upload cannot be pressed, and the check says why.
  await expect(page.locator('#code-port')).toHaveText('No board found');
  await expect(upload).toHaveAttribute('aria-disabled', 'true');
  await lab.command('doctor').click();
  const findings = page.locator('.findings li');
  await expect(findings).toHaveText([/Cable: Problem\. No board was found\./]);

  await pretend(page, { ports: [{ id: '/dev/ttyACM0', name: 'Arduino Uno on ttyACM0', board: 'arduino:avr:uno' }, { id: '/dev/ttyUSB0', name: 'USB serial on ttyUSB0', board: null }] });
  await expect(page.locator('#code-port option')).toHaveText(['Arduino Uno on ttyACM0', 'USB serial on ttyUSB0']);
  await expect(upload).not.toHaveAttribute('aria-disabled', 'true');
  await page.locator('#code-port').selectOption('/dev/ttyUSB0');
  await upload.click();
  await expect(verdict(page)).toHaveText('Uploading. Do not unplug the board.');
  await expect(page.locator('[data-upload=ok]')).toHaveText('The program is on the real board');
  // The virtual board was not touched.
  await expect(running(page)).toBeHidden();
  await lab.command('doctor').click();
  await expect(findings).toHaveText([/^Cable: OK\./, /^Permission: OK\./, /^Port in use: OK\./, /^Chip: OK\./, /^Board chosen: OK\./]);

  // The serial monitor listens to the real board on the same panel.
  await page.locator('#serial-from').selectOption('/dev/ttyUSB0');
  await expect(page.locator('#serial-speed')).toBeEnabled();
  await expect(serialOut(page)).toContainText('Real board at 9600 baud');
  await expect(serialOut(page)).toContainText('count 2');
  await page.getByLabel('Text to send to the board').fill('ping');
  await page.getByLabel('Text to send to the board').press('Enter');
  await expect(serialOut(page)).toContainText('You sent: ping');

  // A fault: the upload fails with its reason, and what was found is listed in the order it was found.
  await pretend(page, {
    findings: [
      { check: 'cable', state: 'ok', text: 'The board is plugged in and answers.' },
      { check: 'permission', state: 'problem', text: 'Anu may not use the port. Add yourself to the group “dialout”, then log in again.' },
      { check: 'chip', state: 'unknown', text: 'Not checked, because the port could not be opened.' },
    ],
  });
  await page.keyboard.press('Control+u');
  await expect(page.locator('[data-upload=failed]')).toHaveText('The upload failed');
  await expect(page.locator('.result-body')).toContainText('The program did not reach the board.');
  await expect(findings).toHaveText([/^Cable: OK\./, /^Permission: Problem\. Anu may not use the port\./, /^Chip: Not checked\./]);
  await shot(page, 'code-upload-failed');
  // Unplugged: the list of ports follows.
  await pretend(page, { ports: [] });
  await expect(page.locator('#code-port')).toHaveText('No board found');
  await expect(upload).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#serial-from option')).toHaveCount(1);
});

test('a program that cannot start says why, where the result is shown', async ({ lab, page }) => {
  await lab.place('arduino-uno', [0, 0]);
  await lab.openCode();
  // A program that is no program, as a build for the wrong chip would be.
  await page.evaluate(() => {
    const { code } = window.anuHost;
    const build = code.build.bind(code);
    code.build = async (sketch, board) => {
      const result = await build(sketch, board);
      return result.ok ? { ...result, hex: 'not a program' } : result;
    };
  });
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText("The program can't be started");
  await expect(running(page)).toHaveAttribute('data-look', 'bad');
});

test('pin names from the circuit: one file, one undo step, fresh with every build, and never over the user’s own', async ({ lab, page }) => {
  await lab.open();
  await lab.example('uno-knob');
  await lab.openCode();
  const pins = page.locator('[data-command="file-pins"]');
  await pins.click();
  await expect(page.locator('.file-tab[aria-selected=true]')).toHaveText('pins.h');
  await expect(lab.code).toContainText('#define LED1_PIN 9');
  await expect(lab.code).toContainText('#define RV1_PIN  A0');
  await expect(page.locator('.message')).toContainText('2 pin names');
  // The LED gets another name in the circuit; the next build has it.
  await lab.screen('Circuit').click();
  await lab.click([14, -2]);
  await page.getByLabel('Name', { exact: true }).fill('Lamp');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await lab.openCode();
  await page.keyboard.press('Control+b');
  await expect(lab.code).toContainText('#define LAMP_PIN 9');
  await expect(lab.code).not.toContainText('LED1_PIN');
  // A file the user took over is theirs.
  await lab.writeCode('#define MINE 1\n');
  await pins.click();
  await expect(page.locator('.message')).toContainText('You wrote a pins.h of your own');
  await expect(lab.code).toContainText('#define MINE 1');
});

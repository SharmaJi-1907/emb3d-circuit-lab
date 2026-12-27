// Stopping a program at a line, stepping through it and looking at its variables, with the real simulator. A browser
// cannot build: the development page knows the sketch of the simulator's debugger tests and the program built from it.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, type Lab } from './lab.ts';

const SKETCH = readFileSync(new URL('../../sim/test/programs/debug.ino', import.meta.url), 'utf8');
const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });

const panel = (page: Page) => page.getByRole('complementary', { name: 'Debug' });
const headline = (page: Page) => panel(page).getByRole('status');
/** A variable by its name. Its key says where it is from as well: `loop/doubled`. */
const variable = (page: Page, name: string) => panel(page).locator(`tr[data-var$="/${name}"]`);
/** What the window says aloud. */
const said = (page: Page) => page.locator('.unseen[aria-live]');
const value = (page: Page, key: string) => variable(page, key).locator('> td .var-value').first();
/** The marks beside the line numbers: a dot for a stop, an arrow where the program stands. */
const marks = (page: Page) =>
  page.locator('.cm-stops').evaluate((gutter) =>
    [...gutter.querySelectorAll('.cm-gutterElement')].flatMap((el) => {
      const mark = el.firstElementChild;
      if (!mark || getComputedStyle(el).visibility === 'hidden') return [];
      const number = [...gutter.parentElement!.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find((n) => Math.abs(n.getBoundingClientRect().top - el.getBoundingClientRect().top) < 2);
      return [`${number?.textContent} ${mark.className.replace(/cm-/g, '')}`];
    }),
  );

/** Brings a line of the editor into view and clicks its number. */
async function clickLine(page: Page, line: number): Promise<void> {
  await page.locator('.cm-scroller').evaluate((scroller, to) => {
    const height = scroller.querySelector('.cm-line')!.getBoundingClientRect().height;
    scroller.scrollTop = Math.max(0, (to - 6) * height);
  }, line);
  await page.locator('.cm-lineNumbers .cm-gutterElement').filter({ hasText: new RegExp(`^${line}$`) }).click();
}

/** The Uno with an LED on pin 13, and the sketch of the debugger's tests in the editor. */
async function ready(lab: Lab): Promise<void> {
  await lab.open('real');
  await lab.example('uno-blink');
  await lab.openCode();
  await lab.writeCode(SKETCH);
}

/** Thirty pictures of the screen later: long enough for anything that moves to have moved. */
const later = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        let left = 30;
        const next = (): void => void (left-- ? requestAnimationFrame(next) : done());
        next();
      }),
  );

/** What does not fit: a control outside the window, a row wider than its place, or text of the panel that is hard to read. */
function wrongLook(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
    const wrong = new Set<string>();
    const name = (el: Element): string => `${el.tagName}.${el.getAttribute('class')} ${el.textContent?.slice(0, 30)}`;
    for (const el of document.querySelectorAll('button, select, h2')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.scroll')) continue;
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) wrong.add(`outside: ${name(el)}`);
    }
    for (const el of document.querySelectorAll('.top, .code-tools, .file-row, .debug, .debug > .scroll, .debug-steps, .vars')) if (el.scrollWidth > el.clientWidth + 1) wrong.add(`too wide: ${name(el)} ${el.scrollWidth} > ${el.clientWidth}`);
    const g = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
    const rgba = (colour: string): number[] => {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = colour;
      g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data];
    };
    const light = (c: number[]): number => {
      const [r = 0, gr = 0, b = 0] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    };
    const walker = document.createTreeWalker(document.querySelector('.debug')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (!node.textContent?.trim() || !el.checkVisibility() || el.closest('[aria-disabled=true]')) continue;
      let behind: Element | null = el;
      while (behind && rgba(getComputedStyle(behind).backgroundColor)[3]! < 250) behind = behind.parentElement;
      const [a, b] = [light(rgba(getComputedStyle(el).color)), light(rgba(getComputedStyle(behind ?? document.body).backgroundColor))];
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (contrast < 4.5) wrong.add(`${contrast.toFixed(1)}: ${node.textContent.trim().slice(0, 40)}`);
    }
    return [...wrong];
  });
}

test('a line is marked to stop at with a click beside its number or with F9, and the mark stays with its line', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 47);
  expect(await marks(page)).toEqual(['47 stop']);
  // With the keyboard: on the line of the cursor, and said aloud.
  await page.locator('.cm-line', { hasText: 'big = big + sum(3)' }).click();
  await page.keyboard.press('F9');
  await expect(said(page)).toHaveText('Stop set on line 51.');
  expect(await marks(page)).toEqual(['47 stop', '51 stop']);
  // A new line above them: the marks go down with their lines.
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Enter');
  expect(await marks(page)).toEqual(['48 stop', '52 stop']);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('F9');
  await expect(said(page)).toHaveText('Stop set on line 1.');
  await page.keyboard.press('F9');
  await expect(said(page)).toHaveText('Stop taken off line 1.');
  await clickLine(page, 47);
  expect(await marks(page)).toEqual(['51 stop']);

  // Found in the search under the word other tools use, and listed with the shortcuts.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('breakpoint');
  await expect(page.getByRole('dialog').getByRole('option')).toContainText(['Stop at this line: on or off', 'Remove all stops']);
  await page.getByRole('dialog').getByRole('option', { name: /Remove all stops/ }).click();
  expect(await marks(page)).toEqual([]);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('shortcuts');
  await page.keyboard.press('Enter');
  const keys = (name: string) => page.getByRole('dialog').locator('dl.keys > div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
  await expect(keys('Stop at this line: on or off')).toHaveText('F9');
  await expect(keys('Next line')).toHaveText('F10');
  await expect(keys('Into the function on this line')).toHaveText('F11');
  await expect(keys('Out of this function')).toHaveText('Shift+F11');
  await expect(keys('Go on')).toHaveText('F5');
  // The list is longer than a small window: its end can be scrolled to.
  await keys('Out of this function').scrollIntoViewIfNeeded();
  await expect(keys('Out of this function')).toBeInViewport({ ratio: 1 });
  await shot(page, 'debug-shortcuts');
});

test('Debug stops at the marked line before it has run, shows the variables and marks what a step changed', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 47);
  await lab.command('debug').click();
  await expect(headline(page)).toHaveText('Stopped at line 47');
  await expect(panel(page)).toContainText('of sketch.ino, in loop().');
  await expect(said(page)).toHaveText('Built. The program is running on UNO1 and stops at the lines you marked.');
  // The panel takes the place of the result, and the line has its arrow.
  await expect(page.locator('.results')).toBeHidden();
  expect(await marks(page)).toEqual(['47 stop stand']);
  await expect(page.locator('.cm-stood')).toHaveText('  on = true;');

  await expect(panel(page).locator('caption')).toHaveText(['In loop()', 'For the whole program']);
  await expect(value(page, 'doubled')).toHaveText('2');
  await expect(value(page, 'count')).toHaveText('1');
  await expect(value(page, 'big')).toHaveText('-70000');
  await expect(value(page, 'ratio')).toHaveText('1.5');
  await expect(value(page, 'on')).toHaveText('false');
  await expect(value(page, 'letter')).toHaveText("'a'");
  await expect(value(page, 'levels')).toHaveText('[1, 2, 3]');
  await expect(value(page, 'where')).toHaveText('{x: 3, y: -4}');
  await expect(value(page, 'name')).toHaveText('"Anu"');
  await expect(variable(page, 'big').locator('.var-type')).toHaveText('long');
  // What is inside a struct opens.
  await variable(page, 'where').locator('summary').click();
  await expect(variable(page, 'where').locator('tr')).toHaveText([/^x\s*int\s*3$/, /^y\s*int\s*-4$/]);
  await shot(page, 'debug-stopped');

  // One line on: only what that line did is marked as changed.
  await page.keyboard.press('F10');
  await expect(headline(page)).toHaveText('Stopped at line 48');
  expect(await marks(page)).toEqual(['47 stop', '48 stand']);
  await expect(value(page, 'on')).toHaveText('true');
  await expect(variable(page, 'on')).toHaveAttribute('data-changed');
  await expect(variable(page, 'on').locator('.var-changed')).toHaveText('changed');
  await expect(panel(page).locator('tr[data-changed]:not([data-var$="/ticks"])')).toHaveCount(1);
  // What was opened stays open from stop to stop.
  await expect(variable(page, 'where').locator('tr').first()).toBeVisible();
  await expect(variable(page, 'levels').locator('tr').first()).toBeHidden();

  // F5 goes on to the next stop, which is this line again in the next round.
  await page.keyboard.press('F5');
  await expect(headline(page)).toHaveText('Stopped at line 47');
  await expect(value(page, 'count')).toHaveText('2');
  await expect(value(page, 'levels')).toHaveText('[1, 1, 3]');
  await expect(value(page, 'ratio')).toHaveText('3.0');
  await expect(value(page, 'letter')).toHaveText("'b'");
  await expect(value(page, 'big')).toHaveText('-69992');

  // Without the mark it runs on, and the panel says how to stop it again.
  await panel(page).getByRole('button', { name: 'Remove all stops' }).click();
  await page.keyboard.press('F5');
  await expect(headline(page)).toHaveText('Running');
  await expect(panel(page)).toContainText('Mark a line to stop at');
  expect(await marks(page)).toEqual([]);
  await shot(page, 'debug-running');

  // Stop: the result is back in its place, and says what kind of build it was.
  await page.keyboard.press('Shift+F5');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('.results')).toContainText('Built for Debug, which makes the program a little bigger. Upload builds it again for the real board.');
});

test('the circuit stops with the program: its time stands, the LED stays lit, and Pause there goes on', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 47);
  await lab.command('debug').click();
  // Line 47 comes just after pin 13 went high, in the first moments of the program.
  await expect(headline(page)).toHaveText('Stopped at line 47');
  await lab.screen('Circuit').click();
  await expect(page.locator('.time')).toHaveText('0.00 s');
  await expect(lab.command('pause')).toHaveAttribute('aria-pressed', 'true');
  await lab.click([14, -6]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('LED1');
  // The light and the current of that very moment, not the average with the dark time before it.
  await expect(lab.reading('glow')).toHaveText('100%');
  await expect(lab.reading('amps')).toHaveText(/^1[23](\.\d+)? mA$/);
  await later(page);
  await expect(page.locator('.time')).toHaveText('0.00 s');
  await expect(lab.reading('glow')).toHaveText('100%');
  await shot(page, 'debug-circuit');

  // Going on from the circuit: the program runs one round, 20 ms of the circuit's time, and stops at the same line.
  await lab.command('pause').click();
  await expect(page.locator('.time')).toHaveText('0.02 s');
  await expect(lab.command('pause')).toHaveAttribute('aria-pressed', 'true');
  await later(page);
  await expect(page.locator('.time')).toHaveText('0.02 s');
  await lab.screen('Code').click();
  await expect(headline(page)).toHaveText('Stopped at line 47');
  await expect(value(page, 'count')).toHaveText('2');
});

test('into a function, what it was called from, and out of it again', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 51);
  await page.keyboard.press('Control+F5');
  await expect(headline(page)).toHaveText('Stopped at line 51');
  await page.keyboard.press('F11');
  await expect(headline(page)).toHaveText('Stopped at line 23');
  await expect(panel(page)).toContainText('of sketch.ino, in sum(). Called from line 51 of sketch.ino.');
  await expect(panel(page).locator('caption').first()).toHaveText('In sum()');
  await expect(value(page, 'upTo')).toHaveText('3');
  // `int total = 0;` has not run: what its memory holds by chance is not shown as its value.
  await expect(variable(page, 'total').locator('td')).toHaveText('not set yet');
  expect(await marks(page)).toEqual(['23 stand', '51 stop']);
  await page.keyboard.press('F10');
  await expect(headline(page)).toHaveText('Stopped at line 24');
  await page.keyboard.press('F10');
  await expect(headline(page)).toHaveText('Stopped at line 25');
  await expect(value(page, 'total')).toHaveText('0');
  await expect(value(page, 'i')).toHaveText('1');
  await shot(page, 'debug-inside');
  await page.keyboard.press('Shift+F11');
  await expect(headline(page)).toHaveText('Stopped at line 52');
  await expect(panel(page)).toContainText('of sketch.ino, in loop().');
  await expect(value(page, 'big')).toHaveText('-69992');
  await expect(variable(page, 'big')).toHaveAttribute('data-changed');
});

test('Pause shows where a running program is, also in a loop that never ends', async ({ lab, page }) => {
  await ready(lab);
  await lab.command('debug').click();
  await expect(headline(page)).toHaveText('Running');
  // Go on and Pause share one place: only the one that can do something is there.
  await expect(panel(page).getByRole('button', { name: 'Go on' })).toBeHidden();
  await expect(lab.command('debug-next')).toHaveAttribute('aria-disabled', 'true');
  // The third round never leaves line 56.
  await lab.screen('Circuit').click();
  await expect(page.locator('.time')).not.toHaveText(/^0\.[01]/);
  await lab.screen('Code').click();
  await panel(page).getByRole('button', { name: 'Pause' }).click();
  await expect(headline(page)).toHaveText('Paused at line 56');
  expect(await marks(page)).toEqual(['56 stand']);
  await expect(value(page, 'count')).toHaveText('3');
  await expect(panel(page).getByRole('button', { name: 'Pause' })).toBeHidden();
  await panel(page).getByRole('button', { name: 'Go on' }).click();
  await expect(headline(page)).toHaveText('Running');
  expect(await marks(page)).toEqual([]);
});

test('a mark on a line without code moves to the line the program stops at, and says so', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 30);
  await clickLine(page, 58);
  await lab.command('debug').click();
  await expect(page.locator('.message')).toContainText('Line 30 of sketch.ino has no code of its own. The stop is on line 31 now.');
  await expect(headline(page)).toHaveText('Stopped at line 31');
  await expect(panel(page)).toContainText('in an interrupt routine. It interrupted line');
  expect(await marks(page)).toEqual(['31 stop stand', '58 stop']);
  await expect(panel(page).locator('.debug-stops li')).toHaveText(['sketch.ino, line 31', 'sketch.ino, line 58']);
  // The list of stops leads to their lines.
  await panel(page).getByRole('button', { name: 'sketch.ino, line 58' }).click();
  await page.keyboard.press('F9');
  await expect(said(page)).toHaveText('Stop taken off line 58.');
});

test('code that changed after the build is said, and Debug again goes on with the new code', async ({ lab, page }) => {
  await ready(lab);
  await clickLine(page, 47);
  await lab.command('debug').click();
  await expect(headline(page)).toHaveText('Stopped at line 47');
  await page.locator('.cm-line', { hasText: 'on = true;' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' ');
  await expect(panel(page)).toContainText('The code has changed since this program was built.');
  // The arrow would point at a line that may be another one now.
  expect(await marks(page)).toEqual(['47 stop']);
  await page.keyboard.press('Backspace');
  await expect(panel(page)).not.toContainText('The code has changed');
  expect(await marks(page)).toEqual(['47 stop stand']);
});

test('with the keyboard alone, and as a screen reader hears it', async ({ lab, page }) => {
  await ready(lab);
  await page.locator('.cm-line', { hasText: 'on = true;' }).click();
  await page.keyboard.press('F9');
  await page.keyboard.press('Control+F5');
  await expect(headline(page)).toHaveText('Stopped at line 47');
  // The buttons follow each other, and a step leaves the focus on its button for the next one.
  await lab.command('debug-go').focus();
  const focused = (): Promise<string | null> => page.evaluate(() => document.activeElement?.getAttribute('data-command') ?? null);
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('debug-next');
  await page.keyboard.press('Enter');
  await expect(headline(page)).toHaveText('Stopped at line 48');
  expect(await focused()).toBe('debug-next');
  // The word says what changed, not the colour alone.
  await expect(panel(page).getByRole('row', { name: 'on bool true changed' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(headline(page)).toHaveText('Stopped at line 49');
  for (const next of ['debug-into', 'debug-out']) {
    await page.keyboard.press('Tab');
    expect(await focused()).toBe(next);
  }

  await expect(panel(page).getByRole('group', { name: 'Go on or step' }).getByRole('button')).toHaveText(['Go on', 'Next line', 'Into', 'Out']);
  await expect(panel(page).getByRole('button', { name: 'Next line' })).toHaveAttribute('title', 'Next line (F10)');
  await expect(panel(page).getByRole('table', { name: 'In loop()' }).getByRole('rowheader', { name: 'doubled int' })).toBeVisible();
  await expect(panel(page).getByRole('table', { name: 'For the whole program' }).getByRole('row', { name: 'count int 1' })).toBeVisible();
  await expect(lab.command('debug')).toHaveAttribute('title', 'Debug: run, and stop at the lines you marked (Ctrl+F5)');

  // Go on hands the focus to Pause, which takes its place, and Pause hands it back.
  await panel(page).getByRole('button', { name: 'Remove all stops' }).press('Enter');
  await panel(page).getByRole('button', { name: 'Go on' }).press('Enter');
  await expect(headline(page)).toHaveText('Running');
  expect(await focused()).toBe('debug-pause');
  await expect(panel(page).getByRole('group', { name: 'Go on or step' }).getByRole('button')).toHaveText(['Pause', 'Next line', 'Into', 'Out']);
  await page.keyboard.press('Enter');
  await expect(headline(page)).toHaveText(/^Paused at line \d+$/);
  expect(await focused()).toBe('debug-go');
});

test('a board that cannot be stopped line by line runs its program, and says why there are no stops', async ({ lab, page }) => {
  // The stand-in tools of the development page build for debugging only what they know.
  await lab.example('uno-blink');
  await lab.openCode();
  await clickLine(page, 3);
  await lab.command('debug').click();
  await expect(page.locator('.message')).toContainText('cannot be stopped line by line yet, so the program runs without stops.');
  await expect(page.locator('.results .verdict')).toBeVisible();
  await expect(panel(page)).toBeHidden();
  // F5 is Run again where nothing is stopped.
  await page.keyboard.press('Shift+F5');
  await expect(lab.command('stop')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('F5');
  await expect(lab.command('stop')).not.toHaveAttribute('aria-disabled');
});

for (const [width, height] of [
  [1366, 768],
  [1093, 614],
] as const)
  for (const theme of ['dark', 'light'] as const)
    test(`everything fits and can be read at ${width} x ${height}, ${theme}`, async ({ lab, page }) => {
      await page.setViewportSize({ width, height });
      await ready(lab);
      if (theme === 'light') await lab.command('theme').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await clickLine(page, 47);
      await lab.command('debug').click();
      await expect(headline(page)).toHaveText('Stopped at line 47');
      expect(await wrongLook(page)).toEqual([]);
      // The buttons stand in one row.
      const tops = await panel(page).locator('.debug-steps button:visible').evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      expect(tops).toHaveLength(4);
      await page.keyboard.press('F10');
      await expect(variable(page, 'on')).toHaveAttribute('data-changed');
      expect(await wrongLook(page)).toEqual([]);
      // Every button of the panel can be reached by scrolling inside it.
      await panel(page).getByRole('button', { name: 'Remove all stops' }).scrollIntoViewIfNeeded();
      await expect(panel(page).getByRole('button', { name: 'Remove all stops' })).toBeInViewport({ ratio: 1 });
      await shot(page, `debug-${width}-${theme}`);
      await panel(page).getByRole('button', { name: 'Remove all stops' }).click();
      await page.keyboard.press('F5');
      await expect(headline(page)).toHaveText('Running');
      expect(await wrongLook(page)).toEqual([]);
    });

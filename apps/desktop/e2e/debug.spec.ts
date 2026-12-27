// Debugging in the real app, with the real compiler: a stop, a variable, a step into a function and out, and on.
// Needs what app.spec.ts needs, and the arduino:avr pack (ANU_TEST_ARDUINO_DATA, as in packages/build/test).
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';

const packs = process.env.ANU_TEST_ARDUINO_DATA;
const SKETCH = `int count = 0;

int twice(int value) {
  return value * 2;
}

void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  count = count + 1;
  int doubled = twice(count);
  digitalWrite(13, doubled > 2 ? HIGH : LOW);
  delay(10);
}
`;

let home: string;
let app: ElectronApplication;
let page: Page;
let errors: string[];

test.beforeEach(async () => {
  test.skip(!packs, 'set ANU_TEST_ARDUINO_DATA to a folder that holds the arduino:avr pack');
  home = await mkdtemp(join(tmpdir(), 'anu-e2e-'));
  await mkdir(join(home, 'data', 'code'), { recursive: true });
  await symlink(packs!, join(home, 'data', 'code', 'data'));
  app = await _electron.launch({ args: [join(import.meta.dirname, '..'), `--user-data-dir=${join(home, 'data')}`] });
  page = await app.firstWindow();
  errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(String(error)));
  await expect(page.getByRole('application')).toHaveAttribute('data-view', /,/);
});
test.afterEach(async () => {
  if (!packs) return;
  expect(errors).toEqual([]);
  await app.evaluate(({ app: electron }) => electron.exit(0)).catch(() => {});
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('a program built by the real compiler stops at a marked line, shows its variables, steps, and goes on', async () => {
  test.setTimeout(120_000);
  const panel = page.getByRole('complementary', { name: 'Debug' });
  const headline = panel.getByRole('status');
  const value = (name: string) => panel.locator(`tr[data-var$="/${name}"] .var-value`).first();

  await page.locator('.screens').getByRole('button', { name: 'Learn', exact: true }).click();
  await page.locator('[data-example="uno-blink"]').click();
  await page.locator('.screens').getByRole('button', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+a');
  await page.locator('.cm-content').evaluate((el, pasted) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/plain', pasted);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, SKETCH);

  // A stop on line 13, with the keyboard, then Debug.
  await page.locator('.cm-line', { hasText: 'int doubled = twice(count);' }).click();
  await page.keyboard.press('F9');
  await page.keyboard.press('Control+F5');
  await expect(headline).toHaveText('Stopped at line 13', { timeout: 90_000 });
  await expect(panel).toContainText('of sketch.ino, in loop().');
  await expect(value('count')).toHaveText('1');
  await expect(panel.locator('tr[data-var$="/doubled"] td')).toHaveText('not set yet');
  await expect(page.locator('.cm-stood')).toHaveText('  int doubled = twice(count);');
  await page.screenshot({ path: 'test-results/shots/desktop-debug.png' });

  // Into the function, and out of it: the line after the call, with what the call gave.
  await page.keyboard.press('F11');
  await expect(headline).toHaveText('Stopped at line 4');
  await expect(panel).toContainText('of sketch.ino, in twice(). Called from line 13 of sketch.ino.');
  await expect(value('value')).toHaveText('1');
  await page.keyboard.press('Shift+F11');
  await expect(headline).toHaveText('Stopped at line 14');
  await expect(value('doubled')).toHaveText('2');
  await page.keyboard.press('F10');
  await expect(headline).toHaveText('Stopped at line 15');

  // On to the same stop in the next round, then on for good.
  await page.keyboard.press('F5');
  await expect(headline).toHaveText('Stopped at line 13');
  await expect(value('count')).toHaveText('2');
  await expect(panel.locator('tr[data-var$="/count"]')).toHaveAttribute('data-changed');
  await panel.getByRole('button', { name: 'Remove all stops' }).click();
  await page.keyboard.press('F5');
  await expect(headline).toHaveText('Running');
  await page.locator('.screens').getByRole('button', { name: 'Design', exact: true }).click();
  await expect(page.getByLabel('Simulated time')).not.toHaveText(/^0\.0/);
});

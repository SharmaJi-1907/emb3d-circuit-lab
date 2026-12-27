// The virtual Pico and ESP32 in the real app: the files they need come from the app itself, and the program runs in the
// circuit. Needs what app.spec.ts needs, and the test with the Mega also the arduino:avr pack (see debug.spec.ts).
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';

const packs = process.env.ANU_TEST_ARDUINO_DATA;
let home: string;
let app: ElectronApplication;
let page: Page;
let errors: string[];

test.beforeEach(async () => {
  // A chip that boots takes seconds of real time, and more on a busy computer.
  test.setTimeout(240_000);
  home = await mkdtemp(join(tmpdir(), 'anu-e2e-'));
  if (packs) {
    await mkdir(join(home, 'data', 'code'), { recursive: true });
    await symlink(packs, join(home, 'data', 'code', 'data'));
  }
  app = await _electron.launch({ args: [join(import.meta.dirname, '..'), `--user-data-dir=${join(home, 'data')}`] });
  page = await app.firstWindow();
  errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(String(error)));
  await expect(page.getByRole('application')).toHaveAttribute('data-view', /,/, { timeout: 30_000 });
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  await app.evaluate(({ app: electron }) => electron.exit(0)).catch(() => {});
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const BOOT = { timeout: 120_000 };
const command = (id: string): Locator => page.locator(`[data-command="${id}"]:visible`).first();
const screen = (name: string): Promise<void> => page.locator('.screens').getByRole('button', { name, exact: true }).click();
const printed = (): Locator => page.locator('.serial-out');
const running = (): Locator => page.locator('.results .running');

async function example(id: string): Promise<void> {
  await screen('Learn');
  await page.locator(`[data-example="${id}"]`).click();
  await expect(page.getByRole('application')).toBeVisible();
}
/** Opens the Code screen and puts this in place of the file that is shown, as a paste does. */
async function write(text: string): Promise<void> {
  await screen('Code');
  const code = page.locator('.cm-content');
  await code.click();
  await page.keyboard.press('Control+a');
  await code.evaluate((el, pasted) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/plain', pasted);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, text);
}
/** Clicks a place on the page of the circuit, in its squares. */
async function clickAt(x: number, y: number): Promise<void> {
  const at = await page.getByRole('application').evaluate(
    (canvas, place) => {
      const [vx = 0, vy = 0, scale = 1] = canvas.dataset.view!.split(',').map(Number);
      const box = canvas.getBoundingClientRect();
      return { x: box.x + vx + place.x * scale, y: box.y + vy + place.y * scale };
    },
    { x, y },
  );
  await page.mouse.click(at.x, at.y);
}

const BLINK = `from machine import Pin
from time import sleep

led = Pin(16, Pin.OUT)
n = 0
while True:
    led.toggle()
    n += 1
    print('blink', n)
    sleep(0.5)
`;

test('Python on the virtual Pico blinks an LED, prints, and a mistake leads to its line', async () => {
  await example('pico-blink');
  await write(BLINK);
  await command('run').click();
  await expect(printed()).toContainText('blink 2', BOOT);
  await expect(running()).toContainText('Running on');

  // The LED on the page, as its details tell it.
  await screen('Design');
  await clickAt(14, 10);
  const glow = page.locator('.inspector [data-reading="glow"]');
  for (const lit of [/^([1-9]\d|100)%$/, /^0%$/, /^([1-9]\d|100)%$/]) await expect(glow).toHaveText(lit);

  await write('print("before")\nled = Pin(16)\n');
  await command('run').click();
  const problem = page.locator('.problems li');
  await expect(problem).toContainText('main.py, line 2', BOOT);
  await expect(problem).toContainText("NameError: name 'Pin' isn't defined");
  await expect(printed()).toContainText('before');
  await expect(printed()).not.toContainText('blink');
  await expect(running()).toContainText('has ended');
});

test('a program that prints without end leaves the window usable', async () => {
  await example('pico-blink');
  await write("while True:\n    print('hello ' * 20)\n");
  await command('run').click();
  await expect(printed()).toContainText('some text was left out', BOOT);
  // The window still does what it is told, and soon.
  const pause = page.locator('[data-serial="pause"]');
  await pause.click({ timeout: 5000 });
  await expect(pause).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });
  await command('stop').click({ timeout: 5000 });
  await expect(running()).toContainText('The power is off.', { timeout: 5000 });
});

test('Python runs on the virtual ESP32, and a mistake leads to its line', async () => {
  await screen('Code');
  await page.locator('#code-board').selectOption('esp32:esp32:esp32');
  await command('program-new').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('[data-language="python"]').click();
  await dialog.getByRole('button', { name: 'Make it' }).click();
  await write('from machine import Pin\nPin(2, Pin.OUT, value=1)\nprint("hello from the", "ESP32")\nnobody()\n');
  await command('run').click();
  await page.getByRole('button', { name: 'Add it and run' }).click();
  await expect(printed()).toContainText('hello from the ESP32', BOOT);
  const problem = page.locator('.problems li');
  await expect(problem).toContainText('main.py, line 4');
  await expect(problem).toContainText("NameError: name 'nobody' isn't defined");
});

const COUNT = (name: string): string => `import time
i = 0
while True:
    print('${name}', i)
    i += 1
    time.sleep(0.2)
`;

test('a program is changed, stopped, reset, and gone with its board or its project', async () => {
  await example('pico-blink');
  await write(COUNT('one'));
  await command('run').click();
  await expect(printed()).toContainText('one 2', BOOT);
  // What is typed does nothing until Run.
  await write(COUNT('two'));
  await expect(printed()).toContainText('one 8', BOOT);
  await command('run').click();
  await expect(printed()).toContainText('two 2', BOOT);
  await expect(printed()).not.toContainText('one');
  await command('reset').click();
  await expect(printed()).toContainText(/two 2[^]*two 0[^]*two 2/, BOOT);
  await command('stop').click();
  await expect(running()).toContainText('The power is off.');
  await page.locator('[data-serial="clear"]').click();
  await command('power').click();
  await expect(printed()).toContainText(/^two 0\n/, BOOT);

  // Without its board the program is gone. Undo brings the board back, and Run the program.
  await screen('Design');
  await page.getByRole('application').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(page.getByRole('application')).toHaveAccessibleName('Circuit, empty page');
  await screen('Code');
  await expect(running()).toBeHidden();
  await command('undo').click();
  await command('run').click();
  await expect(printed()).toContainText('two 2', BOOT);

  // Another project stops it.
  await screen('Learn');
  await page.locator('[data-example="pico-knob"]').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Don.t save$/ }).click();
  await screen('Code');
  await expect(page.locator('.cm-content')).toContainText('A knob that dims an LED');
  await expect(running()).toBeHidden();
  await command('run').click();
  await expect(running()).toContainText('Running on', BOOT);
});

test('a sketch built by the real compiler runs on the virtual Mega, on a pin and a serial port that only the Mega has', async () => {
  test.skip(!packs, 'set ANU_TEST_ARDUINO_DATA to a folder that holds the arduino:avr pack');
  await screen('Code');
  await page.locator('#code-board').selectOption('arduino:avr:mega');
  await write(`void setup() {
  Serial.begin(9600);
  Serial3.begin(9600);
  pinMode(53, OUTPUT);
  digitalWrite(53, HIGH);
}

void loop() {
  Serial3.println("nobody hears this");
  Serial.print("pin 53 is ");
  Serial.println(digitalRead(53));
  delay(200);
}
`);
  await command('run').click();
  await page.getByRole('button', { name: 'Add it and run' }).click();
  await expect(printed()).toContainText(/pin 53 is 1\s+pin 53 is 1/, BOOT);
  await expect(printed()).not.toContainText('nobody');
  await expect(running()).toContainText('Running on');
});

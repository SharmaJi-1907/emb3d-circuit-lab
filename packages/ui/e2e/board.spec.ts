import type { Page } from '@playwright/test';
import { BLINKING, expect, test } from './lab.ts';

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });
const running = (page: Page) => page.locator('.results .running');
const serialOut = (page: Page) => page.locator('.serial-out');

/** What of the start page does not lie wholly in the window, or has its name cut short. */
function hidden(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wrong: string[] = [];
    const whole = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
    };
    for (const el of document.querySelectorAll('.invitation h2, .group-tabs [role=tab], .examples:not([hidden]) .example')) if (!whole(el)) wrong.push(`outside: ${el.textContent}`);
    for (const el of document.querySelectorAll('.examples:not([hidden]) .example strong')) if (el.scrollWidth > el.clientWidth + 1) wrong.push(`name cut short: ${el.textContent}`);
    const box = document.querySelector('.invitation')!;
    if (box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) wrong.push('the start page scrolls');
    return wrong;
  });
}

for (const [width, height] of [
  [1366, 768],
  [1093, 614],
] as const) {
  test(`the start page shows every example, group by group, with nothing to scroll at ${width}×${height}`, async ({ lab, page }) => {
    await lab.counts(0, 0);
    await page.setViewportSize({ width, height });
    const tabs = page.locator('.group-tabs [role=tab]');
    await expect(tabs).toHaveText(['Basics', 'Parts at work', 'With an Arduino']);
    await expect(page.locator('[data-example]')).toHaveCount(15);
    // The groups are tabs: the arrow keys go through them, and each shows its own examples only.
    await tabs.first().focus();
    const seen: string[] = [];
    for (const [i, count] of [4, 8, 3].entries()) {
      await expect(tabs.nth(i)).toBeFocused();
      await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
      const shown = page.locator('.examples:visible .example');
      await expect(shown).toHaveCount(count);
      await expect(page.locator('.examples:visible')).toHaveAccessibleName(await tabs.nth(i).innerText());
      seen.push(...(await shown.evaluateAll((all) => all.map((el) => el.getAttribute('data-example')!))));
      expect(await hidden(page)).toEqual([]);
      if (i === 0) await shot(page, `start-${width}`);
      await page.keyboard.press('ArrowRight');
    }
    // Round again to the first.
    await expect(tabs.first()).toBeFocused();
    expect(new Set(seen).size).toBe(15);
    // What an example is about is said even where there is only room for its name.
    for (const example of await page.locator('.examples:visible .example').all()) expect(await example.getAttribute('title')).toMatch(/\w+ \w+/);
  });
}

test('an Arduino example opens with its circuit and its program, and Run needs no question', async ({ lab, page }) => {
  await lab.example('uno-knob');
  await lab.counts(6, 7);
  await expect(page.locator('.warnings li')).toHaveCount(0);
  await lab.openCode();
  await expect(lab.code).toContainText('int turned = analogRead(KNOB);');
  await expect(page.locator('#code-board option:checked')).toHaveText('Arduino Uno (in the circuit)');
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // One Undo takes the whole example away again, code and all.
  await page.keyboard.press('Shift+F5');
  await lab.screen('Circuit').click();
  await lab.command('undo').click();
  await lab.counts(0, 0);
  await lab.openCode();
  await expect(lab.code).toContainText('digitalWrite(LED_BUILTIN, HIGH);');
});

// These three run a real program in the real simulator. The page's rules forbid code made from text, so here it goes an
// instruction at a time (`make()` in packages/sim/vendor/bredbord/engine/sim/avr-jit.ts).
test('with the real simulator: the blink example blinks its LED and the light of the board', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('uno-blink');
  await lab.counts(5, 4);
  await lab.openCode();
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  await expect.poll(() => running(page).textContent(), BLINKING).toContain('Its L light is on.');
  await expect.poll(() => running(page).textContent(), BLINKING).toContain('Its L light is off.');
  await lab.screen('Circuit').click();
  await lab.click([14, -6]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('LED1');
  await expect.poll(() => lab.reading('glow').textContent(), BLINKING).toMatch(/^[1-9]\d*%$/);
  await expect.poll(() => lab.reading('glow').textContent(), BLINKING).toBe('0%');
  const light = async (): Promise<number> => (await lab.paint([3.4, -9.3]))[3]!;
  await expect.poll(light, BLINKING).toBeGreaterThan(100);
  await expect.poll(light, BLINKING).toBeLessThan(60);
});

test('with the real simulator: a board that no power reaches is not said to be running, and what helps is said', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('uno-blink');
  await lab.click([0, -9]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('UNO1');
  await page.getByLabel('Powered by USB').uncheck();
  await lab.openCode();
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('The program is on UNO1, but no power reaches the board. Tick “Powered by USB” for it, or join a supply.');
  await expect(running(page)).not.toContainText('Running');
  await lab.screen('Circuit').click();
  await page.getByLabel('Powered by USB').check();
  await lab.screen('Code').click();
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
});

test('with the real simulator: the knob example prints the knob and dims the LED with it', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('uno-knob');
  await lab.openCode();
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  const newest = async (): Promise<number> => Number(((await serialOut(page).textContent()) ?? '').trim().split('\n').at(-1));
  // 30 % of 1023.
  await expect.poll(newest).toBeGreaterThan(295);
  expect(await newest()).toBeLessThan(315);
  await lab.screen('Circuit').click();
  await lab.click([14, -2]);
  await expect(lab.reading('glow')).toHaveText(/^[1-9]\d*%$/);
  const dim = Number.parseInt(await lab.reading('glow').innerText());
  // Turned up to 80 %: brighter, and the numbers follow.
  await lab.click([-13, 3]);
  const slider = page.getByRole('slider');
  await expect(slider).toBeFocused();
  await slider.fill('800');
  await expect(page.locator('.slider-popup output')).toHaveText('80%');
  await page.keyboard.press('Escape');
  await lab.click([14, -2]);
  await expect.poll(async () => Number.parseInt(await lab.reading('glow').innerText())).toBeGreaterThan(dim);
  // The LED is off half of the time, and still takes power: the panel says how much on average, each reading on one line.
  await expect(lab.reading('watts')).toHaveText(/^[1-9][\d.]* mW$/);
  for (const name of ['volts', 'amps', 'watts']) expect((await lab.reading(name).boundingBox())!.height, name).toBeLessThan(32);
  await shot(page, 'knob-real');
  await lab.screen('Code').click();
  await expect.poll(newest).toBeGreaterThan(805);
  expect(await newest()).toBeLessThan(830);
  // The plotter draws the same numbers.
  await page.locator('[data-serial=plot]').click();
  await expect(page.locator('.plot-legend')).toContainText(/8[0-3]\d/);
});

test('with the real simulator: the button example lights its LED while the button is held, and the button is drawn closed', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('uno-button');
  await lab.openCode();
  await page.keyboard.press('F5');
  await expect(running(page)).toContainText('Running on UNO1 in the circuit.');
  await lab.screen('Circuit').click();
  await lab.click([14, -1]);
  await expect(lab.reading('glow')).toHaveText('0%');
  // The bar of the button stands above its contacts, and lies on them while it is held.
  const bar = (): Promise<number> => lab.ink([9.5, 5.7], [10.5, 5.95]);
  expect(await bar()).toBe(0);
  await lab.point([10, 5.8]);
  await page.mouse.down();
  await expect(lab.reading('glow')).toHaveText(/^[1-9]\d*%$/);
  await expect.poll(bar).toBeGreaterThan(10);
  await shot(page, 'button-held');
  await page.mouse.up();
  await expect.poll(bar).toBe(0);
  await lab.click([14, -1]);
  await expect(lab.reading('glow')).toHaveText('0%');
});

test('a closed switch and a held button are drawn closed, and open ones open', async ({ lab, page }) => {
  await lab.place('switch', [0, 0]);
  await lab.power(true);
  await lab.click([8, 8]);
  // The arm of an open switch stands up from its first contact. Closed, it lies flat between the two.
  const raised = (): Promise<number> => lab.ink([0.2, -0.9], [0.7, -0.35]);
  expect(await raised()).toBeGreaterThan(3);
  await lab.click([0, 0]);
  await lab.click([8, 8]);
  await expect.poll(raised).toBe(0);
  await lab.click([0, 0]);
  await lab.click([8, 8]);
  await expect.poll(raised).toBeGreaterThan(3);

  // The bar of a button stands above its contacts, and lies on them for as long as it is held.
  await lab.place('push-button', [0, 5]);
  await lab.click([8, 8]);
  const bar = (): Promise<number> => lab.ink([-0.5, 4.7], [0.5, 4.95]);
  expect(await bar()).toBe(0);
  await lab.point([0, 4.8]);
  await page.mouse.down();
  await expect.poll(bar).toBeGreaterThan(10);
  await page.mouse.up();
  await expect.poll(bar).toBe(0);
});

test('with the real simulator: a wave is read as a multimeter reads it, with its average and its RMS', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('wave');
  await lab.power(true);
  await lab.click([5, 0]);
  // The wave swings round 0 V, so its average says little: the RMS is given too, in words and not by colour.
  await expect(lab.reading('volts')).toHaveText(/^0 V · 1\.\d\d V RMS$/);
  await expect(lab.reading('amps')).toHaveText(/^0 A · \d[\d.]* [mµ]?A RMS$/);
  // Two numbers still fit on one line, also on the smallest screen.
  await page.setViewportSize({ width: 1093, height: 614 });
  const row = lab.reading('volts');
  expect(await row.evaluate((dd) => [dd.getClientRects().length, dd.parentElement!.scrollWidth <= dd.parentElement!.clientWidth, dd.getBoundingClientRect().right <= innerWidth])).toEqual([1, true, true]);
  // A steady voltage has one number.
  await lab.command('new').click();
  await lab.example('led');
  await lab.power(true);
  await lab.click([5, 0]);
  await expect(lab.reading('volts')).toHaveText(/^\d[\d.]* V$/);
});

test('a part moved with the arrow keys onto a pin is joined to it, in the same undo step', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.place('resistor', [5, 0]);
  await lab.counts(2, 0);
  // Its left pin is one square from the right pin of the first.
  await lab.click([5, 0]);
  await page.keyboard.press('ArrowLeft');
  await lab.counts(2, 1);
  await page.keyboard.press('Control+z');
  await lab.counts(2, 0);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R2');
  // Back where it was: the move and the join were one step.
  await page.keyboard.press('ArrowLeft');
  await lab.counts(2, 1);
});

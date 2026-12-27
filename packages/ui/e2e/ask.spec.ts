import type { Page } from '@playwright/test';
import { expect, test, type Lab } from './lab.ts';

/** The Ask screen in front, with its question field. */
async function openAsk(page: Page): Promise<void> {
  await page.locator('.screens').getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.locator('.ask-field')).toBeFocused();
}

/** Types a question and sends it with Enter. Gives its answer, which stays the same one when newer answers come above it. */
async function askFor(page: Page, question: string): Promise<ReturnType<Page['locator']>> {
  const before = await page.locator('.ask-answer').count();
  await page.locator('.ask-field').fill(question);
  await page.keyboard.press('Enter');
  await expect(page.locator('.ask-answer')).toHaveCount(before + 1);
  const number = await page.locator('.ask-answer').first().getAttribute('data-answer');
  return page.locator(`.ask-answer[data-answer="${number}"]`);
}

const value = (answer: ReturnType<Page['locator']>, id: string): ReturnType<Page['locator']> => answer.locator(`[data-value="${id}"] dd`);

/** Every text and button of the Ask screen is inside its column, and nothing is wider than its place. */
async function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wrong: string[] = [];
    const name = (el: Element): string => `${el.tagName}.${el.getAttribute('class')} ${el.textContent?.slice(0, 30)}`;
    const scroll = document.querySelector('.ask-scroll')!;
    const column = document.querySelector('.ask-column')!.getBoundingClientRect();
    if (scroll.scrollWidth > scroll.clientWidth + 1) wrong.push('the Ask screen scrolls sideways');
    for (const el of document.querySelectorAll('.ask button, .ask input, .ask h2, .ask h3, .ask h4, .ask p, .ask dt, .ask dd, .ask li')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.left < column.left - 0.5 || r.right > column.right + 0.5) wrong.push(`outside the column: ${name(el)}`);
      if (el.scrollWidth > el.clientWidth + 1) wrong.push(`cut off: ${name(el)}`);
    }
    for (const el of document.querySelectorAll('.top button')) {
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) wrong.push(`outside the window: ${name(el)}`);
    }
    return wrong;
  });
}

/** Contrast of every piece of text on the Ask screen against what is behind it, the hint in the empty field too. */
async function lowContrast(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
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
    const contrast = (text: string, behind: string): number => {
      const [a, b] = [light(rgba(text)), light(rgba(behind))];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const wrong = new Set<string>();
    const walker = document.createTreeWalker(document.querySelector('.ask')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (!node.textContent?.trim() || !el.checkVisibility()) continue;
      let behind: Element | null = el;
      while (behind && rgba(getComputedStyle(behind).backgroundColor)[3]! < 250) behind = behind.parentElement;
      const found = contrast(getComputedStyle(el).color, getComputedStyle(behind ?? document.body).backgroundColor);
      if (found < 4.5) wrong.add(`${found.toFixed(1)}: ${node.textContent.trim().slice(0, 40)}`);
    }
    const field = document.querySelector('.ask-field')!;
    const hint = contrast(getComputedStyle(field, '::placeholder').color, getComputedStyle(field).backgroundColor);
    if (hint < 4.5) wrong.add(`${hint.toFixed(1)}: the hint in the field`);
    return [...wrong];
  });
}

/** One answer of each kind on the page: a calculation, pins of a board, a how-to, "I need more" and "no data". */
async function fill(page: Page): Promise<void> {
  for (const question of ['What resistor for a red LED on 5 V?', 'which pins of the uno have pwm', 'how do I draw a wire', 'voltage divider 9v 10k', 'who won the world cup']) await askFor(page, question);
}

async function ledWithPower(lab: Lab): Promise<void> {
  await lab.example('led');
  await lab.counts(4, 4);
  await lab.power(true);
}

test('the Ask screen says where its answers come from, and that no model and no internet is used', async ({ lab, page }) => {
  await lab.open();
  await openAsk(page);
  await expect(page.locator('.ask-about')).toContainText('Answers come from Anu’s own data');
  await expect(page.locator('.ask-about')).toContainText('No internet and no AI model is used.');
  await expect(page.locator('.ask-about')).toContainText('does not guess');
  // It is a place to ask, not an "AI": the word stands only where the screen says that there is none.
  expect((await page.locator('.ask').innerText()).match(/\bAI\b/g)).toHaveLength(1);
  await expect(page.getByLabel('Your question')).toBeFocused();
  await expect(page.locator('[data-starters] .ask-chip').first()).toBeVisible();
  await expect(page.locator('.ask-answer')).toHaveCount(0);
});

test('a calculation is answered with its values, its steps and its sources, with the keyboard only', async ({ lab, page }) => {
  await lab.open();
  await page.locator('.screens').getByRole('button', { name: 'Ask', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.ask-field')).toBeFocused();
  await page.keyboard.type('what resistor for a red led on 5v');
  await page.keyboard.press('Enter');
  const answer = page.locator('.ask-answer[data-answer="1"]');
  await expect(answer).toHaveAttribute('data-status', 'answer');
  await expect(answer.locator('.ask-question')).toHaveText('You asked: what resistor for a red led on 5v');
  // (5 V − 1.64 V) / 20 mA = 168 Ω, and the next E12 value is 180 Ω.
  await expect(value(answer, 'exact')).toHaveText('168 Ω');
  await expect(value(answer, 'resistor')).toHaveText('180 Ω');
  await expect(answer.locator('.ask-steps li').first()).toContainText('R = (supply voltage');
  await expect(answer.locator('.ask-sources li').first()).toBeVisible();
  // It is read aloud, and the field is ready for the next question.
  await expect(page.locator('[role=status]')).toContainText('Answer. Put 180 Ω in series with the LED.');
  await expect(page.locator('.ask-field')).toBeFocused();
  await expect(page.locator('.ask-field')).toHaveValue('');
  // Up brings the question back, Esc empties the field.
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.ask-field')).toHaveValue('what resistor for a red led on 5v');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ask-field')).toHaveValue('');
  // Tab goes on to the Ask button, then into the answer.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Ask', exact: true }).last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Clear the answers' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(answer.locator('button').first()).toBeFocused();
});

test('letters typed into a question are never keys of another screen', async ({ lab, page }) => {
  await openAsk(page);
  // W draws a wire, P is the power, R turns and M mirrors on the Circuit screen.
  await page.keyboard.type('wprm1');
  await expect(page.locator('.ask-field')).toHaveValue('wprm1');
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Ask');
  await page.locator('.screens').getByRole('button', { name: 'Circuit', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'false');
  await lab.counts(0, 0);
});

test('without data it says so, names questions it can answer, and shows typed HTML as plain text', async ({ lab, page }) => {
  await lab.open();
  await openAsk(page);
  const none = await askFor(page, 'who won the world cup');
  await expect(none).toHaveAttribute('data-status', 'unknown');
  await expect(none.locator('.ask-text')).toContainText("I don't have data on this.");
  await expect(none.locator('.ask-values')).toHaveCount(0);
  await expect(none.locator('.ask-sources')).toHaveCount(0);
  // One of the questions it names is asked with a click, and is answered.
  await none.locator('.ask-chip').first().click();
  await expect(page.locator('.ask-answer')).toHaveCount(2);
  await expect(page.locator('.ask-answer').first()).not.toHaveAttribute('data-status', 'unknown');

  const typed = '<img src=x onerror=alert(1)> <b>bold</b>';
  const html = await askFor(page, typed);
  await expect(html).toHaveAttribute('data-status', 'unknown');
  await expect(html.locator('.ask-question')).toHaveText(`You asked: ${typed}`);
  await expect(page.locator('.ask img, .ask b')).toHaveCount(0);

  // Something is missing: it says what, and does not make a value up.
  const missing = await askFor(page, 'voltage divider 9v 10k');
  await expect(missing).toHaveAttribute('data-status', 'cannot');
  await expect(missing.locator('.ask-text')).toContainText('two resistors');
  await expect(missing.locator('.ask-values')).toHaveCount(0);
  // A unit that misleads: 20 MA is twenty million amps.
  const unit = await askFor(page, 'voltage across 100 ohm with 20 MA');
  await expect(unit).toHaveAttribute('data-status', 'cannot');
  await expect(unit.locator('.ask-text')).toContainText('20mA');
});

test('the questions to try are answered with one click each', async ({ lab, page }) => {
  await lab.open();
  await openAsk(page);
  const chips = page.locator('[data-starters] .ask-chip');
  const count = await chips.count();
  expect(count).toBeGreaterThanOrEqual(10);
  for (let i = 0; i < count; i++) {
    await chips.nth(i).click();
    await expect(page.locator('.ask-answer')).toHaveCount(i + 1);
    await expect(page.locator('.ask-answer').first(), await chips.nth(i).innerText()).not.toHaveAttribute('data-status', 'unknown');
  }
  await page.getByRole('button', { name: 'Clear the answers' }).click();
  await expect(page.locator('.ask-answer')).toHaveCount(0);
  await expect(page.locator('.ask-field')).toBeFocused();
});

test('it answers about the open circuit with the values of the Circuit screen, and leads to the part', async ({ lab, page }) => {
  await openAsk(page);
  const empty = await askFor(page, 'what is the current through R1');
  await expect(empty).toHaveAttribute('data-status', 'cannot');
  await expect(empty.locator('.ask-text')).toContainText('empty');

  await page.locator('.screens').getByRole('button', { name: 'Circuit', exact: true }).click();
  await lab.example('led');
  await lab.counts(4, 4);
  await openAsk(page);
  const off = await askFor(page, 'what is the current through R1');
  await expect(off.locator('.ask-text')).toContainText('Switch the power on first');

  await off.locator('[data-action=go]').click();
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Circuit');
  await lab.power(true);
  await openAsk(page);
  const live = await askFor(page, 'what is the current through R1');
  await expect(live).toHaveAttribute('data-status', 'answer');
  const amps = await value(live, 'amps').innerText();
  expect(amps).toMatch(/^\d[\d.]* mA$/);
  await expect(live.locator('.ask-sources')).toContainText('simulator');
  const fine = await askFor(page, 'what is wrong with my circuit');
  await expect(fine.locator('.ask-text')).toContainText('nothing wrong');
  const joined = await askFor(page, 'what is R1 connected to');
  await expect(joined.locator('.ask-text')).toContainText('LED1');

  // The button shows the part on the Circuit screen, where the details panel has the same value.
  await live.locator('[data-action=show]').click();
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Circuit');
  await expect(lab.reading('amps')).toHaveText(amps);
});

test('an answer can open an example and put a part on the circuit', async ({ lab, page }) => {
  await openAsk(page);
  const how = await askFor(page, 'how do I open an example');
  await expect(how).toHaveAttribute('data-topic', 'how');
  await how.locator('[data-action=example]').first().click();
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Circuit');
  await lab.counts(4, 4);

  await openAsk(page);
  const part = await askFor(page, 'what is a capacitor');
  await expect(part.locator('.ask-text')).toContainText('Stores charge');
  await part.locator('[data-action=place]').click();
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Circuit');
  // The capacitor is in the hand: one click puts it down.
  await lab.click([12, 8]);
  await expect(lab.canvas).toHaveAccessibleName(/^Circuit with 5 parts/);
});

test('how-to answers name the real commands and their keys', async ({ lab, page }) => {
  await lab.open();
  await openAsk(page);
  const wire = await askFor(page, 'how do I draw a wire');
  await expect(wire.locator('.ask-steps')).toContainText('Draw a wire (W)');
  const turn = await askFor(page, 'how to rotate a part');
  await expect(turn.locator('.ask-text')).toContainText('Press R');
  const save = await askFor(page, 'how can I save my project');
  await expect(save.locator('.ask-text')).toContainText('Ctrl+S');
  const build = await askFor(page, 'how do I build my code');
  await expect(build.locator('.ask-text')).toContainText('Build');
  await build.locator('[data-action=go]').click();
  await expect(page.locator('.screen[aria-current=page]')).toHaveText('Code');
});

for (const [name, width, height] of [
  ['the smallest screen', 1366, 768],
  ['the smallest screen at 125 %', 1093, 614],
] as const) {
  test(`nothing of the Ask screen is cut off on ${name}`, async ({ lab, page }) => {
    await page.setViewportSize({ width, height });
    await openAsk(page);
    expect(await cutOff(page)).toEqual([]);
    await fill(page);
    expect(await cutOff(page)).toEqual([]);
    // The newest answer begins inside the window, without scrolling.
    const top = await page.locator('.ask-answer').first().evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeLessThan(height - 120);
    // A long answer about live values, and a question as long as the field takes.
    await page.locator('.screens').getByRole('button', { name: 'Circuit', exact: true }).click();
    await ledWithPower(lab);
    await openAsk(page);
    await askFor(page, 'what is R1');
    await askFor(page, 'averyveryverylongwordwithoutanyspace'.repeat(8));
    expect(await cutOff(page)).toEqual([]);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the ${theme} theme has clear text on the Ask screen`, async ({ lab, page }) => {
    if (theme === 'light') await lab.command('theme').click();
    await openAsk(page);
    expect(await lowContrast(page)).toEqual([]);
    await fill(page);
    expect(await lowContrast(page)).toEqual([]);
  });
}

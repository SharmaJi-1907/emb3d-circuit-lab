// One Run: the green button of the top bar runs the circuit and, with it, the program of its board.
import { BLINKING, expect as quickExpect, test } from './lab.ts';

// A real program in the real simulator, an instruction at a time: slow, and slower still when other tests run beside it.
const expect = quickExpect.configure({ timeout: 60_000 });
test.describe.configure({ timeout: 400_000 });
const PATIENT = { ...BLINKING, timeout: 60_000 };

test('one Run: the green button builds and starts the program of the board, and the Code screen is never opened', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('uno-blink');
  await lab.counts(5, 4);
  // What the button says is kept, because a build can be over in a moment.
  await page.locator('.run .run-word').evaluate((word) => {
    const said: string[] = [];
    Object.assign(window, { anuSaid: said });
    new MutationObserver(() => said.push(word.textContent ?? '')).observe(word, { childList: true, characterData: true, subtree: true });
  });
  const power = page.getByRole('switch', { name: 'Power' });
  await lab.command('power').click();
  await expect(power).toHaveAttribute('aria-checked', 'true');
  await expect(power).toHaveText('Stop');
  expect(await page.evaluate(() => (window as unknown as { anuSaid: string[] }).anuSaid)).toContain('Building…');
  await expect(lab.screen('Design')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.message')).toBeHidden();
  // The LED on pin 13 goes on and off, which only the program can do.
  await lab.click([14, -6]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('LED1');
  await expect.poll(() => lab.reading('glow').textContent(), PATIENT).toMatch(/^[1-9]\d*%$/);
  await expect.poll(() => lab.reading('glow').textContent(), PATIENT).toBe('0%');
  // Stop stops the program with the power.
  await lab.command('power').click();
  await expect(power).toHaveAttribute('aria-checked', 'false');
  await expect(power).toHaveText('Run');
});

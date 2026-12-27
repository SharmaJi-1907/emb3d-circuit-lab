import type { Page } from '@playwright/test';
import { expect, test } from './lab.ts';

/** Everything a user needs is inside the window, and no row is wider than its place. */
async function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wrong: string[] = [];
    const name = (el: Element): string => `${el.tagName}.${el.getAttribute('class')} ${el.textContent?.slice(0, 30)}`;
    for (const el of document.querySelectorAll('button, input, select, h2, .time, .legend')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.scroll')) continue;
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) wrong.push(`outside: ${name(el)}`);
    }
    for (const el of document.querySelectorAll('.top, .status, .tool-row, .run-bar, .library, .chip-row, .drawer-tabs, .inspector > .scroll, .card-tabs, .scope, .scope > .panel-head, .scope-body, .channel, .channel-head, .figures, .warnings, .pins, .code-tools, .file-row, .results, .serial, .serial > .panel-head, .serial-in, .plot'))
      if (el.scrollWidth > el.clientWidth + 1) wrong.push(`too wide: ${name(el)} ${el.scrollWidth} > ${el.clientWidth}`);
    for (const el of document.querySelectorAll('.scope, .scope-body, .channel')) if (el.scrollHeight > el.clientHeight + 1) wrong.push(`too tall: ${name(el)}`);
    // The card floats over the drawing, and never out of it.
    const [card, around] = [document.querySelector('.inspector'), document.querySelector('.views')];
    if (card?.checkVisibility() && around) {
      const [c, v] = [card.getBoundingClientRect(), around.getBoundingClientRect()];
      if (c.left < v.left || c.top < v.top || c.right > v.right + 0.5 || c.bottom > v.bottom + 0.5) wrong.push('the card leaves the drawing');
    }
    return wrong;
  });
}

/** Contrast of text against what is behind it, for every piece of text on the screen. */
async function lowContrast(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    // Buttons fade to their new colour. Halfway there the contrast means nothing.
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
    const wrong = new Set<string>();
    /** The element round this one. The code editor is in a shadow root: from its top, that is the element that holds the root. */
    const round = (el: Element): Element | null => el.parentElement ?? (el.parentNode instanceof ShadowRoot ? el.parentNode.host : null);
    const look = (root: Node): void => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement!;
        if (!node.textContent?.trim() || !el.checkVisibility() || el.closest('.unseen, [aria-disabled=true], option, script')) continue;
        let behind: Element | null = el;
        while (behind && rgba(getComputedStyle(behind).backgroundColor)[3]! < 250) behind = round(behind);
        const [a, b] = [light(rgba(getComputedStyle(el).color)), light(rgba(getComputedStyle(behind ?? document.body).backgroundColor))];
        const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (contrast < 4.5) wrong.add(`${contrast.toFixed(1)}: ${node.textContent.trim().slice(0, 40)}`);
      }
      for (const el of root instanceof Element || root instanceof ShadowRoot ? root.querySelectorAll('*') : []) if (el.shadowRoot) look(el.shadowRoot);
    };
    look(document.body);
    return [...wrong];
  });
}

const SIZES = [
  ['the smallest screen', 1366, 768],
  ['a large screen', 1920, 1080],
  ['a large screen at 125 %', 1536, 864],
  ['the smallest screen at 125 %', 1093, 614],
] as const;

for (const [name, width, height] of SIZES) {
  test(`nothing is cut off on ${name}`, async ({ lab, page }) => {
    await page.setViewportSize({ width, height });
    expect(await cutOff(page)).toEqual([]);
    await lab.example('charging');
    await lab.power(true);
    await lab.click([5, 0]);
    await expect(lab.reading('amps')).toHaveText(/A$/);
    expect(await cutOff(page)).toEqual([]);
  });
}

const BROKEN = `void setup() {
  pinMode(13, OUTPUT)
}

void loop() {
  Serial.println(analogRead(A0), DEC);  // a long line, to see that the list of problems wraps and the editor scrolls
}
`;

for (const [name, width, height] of SIZES) {
  test(`nothing of the Code screen is cut off on ${name}`, async ({ lab, page }) => {
    await page.setViewportSize({ width, height });
    await lab.example('uno-knob');
    await lab.openCode();
    expect(await cutOff(page)).toEqual([]);
    // Running, with text coming in, and then drawn as a curve.
    await page.keyboard.press('F5');
    await expect(page.locator('.running')).toContainText('Running on UNO1');
    await expect(page.locator('.serial-out')).toContainText(/\d/);
    expect(await cutOff(page)).toEqual([]);
    await page.locator('[data-serial=plot]').click();
    await expect(page.locator('.plot-legend')).toContainText(/\d/);
    expect(await cutOff(page)).toEqual([]);
    // A mistake, with the compiler's own words under it.
    await page.keyboard.press('Shift+F5');
    await lab.writeCode(BROKEN);
    await page.keyboard.press('Control+b');
    await expect(page.locator('.problems li')).toHaveCount(1);
    expect(await cutOff(page)).toEqual([]);
    // The editor keeps a few lines of room, the serial monitor too.
    const rooms = await page.evaluate(() => ['.code-editor', '.serial-body'].map((s) => Math.round(document.querySelector(s)!.getBoundingClientRect().height)));
    expect(Math.min(...rooms), `editor and serial monitor: ${rooms.join(', ')} px high`).toBeGreaterThan(95);
    await page.locator('[data-command=packs]:visible').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the ${theme} theme has clear text on the Code screen, in the editor too`, async ({ lab, page }) => {
    if (theme === 'light') await lab.command('theme').click();
    await lab.example('uno-knob');
    await lab.openCode();
    // The editor's own text is looked at: comments, names, numbers and the line numbers are all in there.
    await expect(page.locator('.cm-lineNumbers .cm-gutterElement').nth(3)).toHaveText('3');
    expect(await lowContrast(page)).toEqual([]);
    await page.keyboard.press('F5');
    await expect(page.locator('.serial-out')).toContainText(/\d/);
    expect(await lowContrast(page)).toEqual([]);
    await page.locator('[data-serial=plot]').click();
    await expect(page.locator('.plot-legend')).toContainText(/\d/);
    expect(await lowContrast(page)).toEqual([]);
    await page.keyboard.press('Shift+F5');
    await lab.writeCode(BROKEN);
    await page.keyboard.press('Control+b');
    await expect(page.locator('.problems li')).toHaveCount(1);
    expect(await lowContrast(page)).toEqual([]);
    await page.locator('[data-command=packs]:visible').click();
    await expect(page.getByRole('dialog')).toContainText('Arduino AVR Boards');
    expect(await lowContrast(page)).toEqual([]);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the ${theme} theme has clear text everywhere, and the page follows it`, async ({ lab, page }) => {
    if (theme === 'light') await lab.command('theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const sum = async (): Promise<number> => (await lab.paint([0.5, 0.5], '.page-still')).slice(0, 3).reduce((a, b) => a + b, 0);
    if (theme === 'light') await expect.poll(sum).toBeGreaterThan(700);
    else await expect.poll(sum).toBeLessThan(120);
    expect(await lowContrast(page)).toEqual([]);
    await lab.example('led');
    await lab.power(true);
    await lab.click([5, 0]);
    await page.getByLabel('Resistance').fill('10');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-code=led-too-much]')).toBeVisible();
    expect(await lowContrast(page)).toEqual([]);
    // Kept for next time.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  });
}

test('with less motion, the current is shown by arrows that stand still', async ({ lab, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await lab.example('led');
  await lab.power(true);
  await lab.command('pause').click();
  const picture = (): Promise<string> => page.locator('.page-live').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await picture();
  await lab.command('pause').click();
  await expect(page.locator('.time')).toHaveText(/^[1-9]/);
  expect(await picture()).toBe(before);
});

test('300 parts with live data stay smooth', async ({ lab, page }) => {
  // A lot of work for the stand-in simulator, when other programs need the processor too.
  test.slow();
  await page.evaluate(() => {
    const parts: object[] = [{ id: 'gnd', type: 'ground', x: -6, y: 5 }];
    const wires: object[] = [];
    // Rows of battery, resistor and LED, each row its own ring.
    for (let i = 0; i < 100; i++) {
      const [x, y] = [(i % 10) * 16, Math.floor(i / 10) * 9];
      parts.push({ id: `b${i}`, type: 'battery', x, y: y + 2 }, { id: `r${i}`, type: 'resistor', x: x + 5, y, props: { ohms: 470 } }, { id: `d${i}`, type: 'led', x: x + 10, y: y + 2, turn: 1 });
      const wire = (n: number, a: object, b: object, bends: object[] = []): number => wires.push({ id: `w${n}x${i}`, a, b, bends });
      wire(1, { part: `b${i}`, pin: 'plus' }, { part: `r${i}`, pin: '1' });
      wire(2, { part: `r${i}`, pin: '2' }, { part: `d${i}`, pin: 'a' });
      wire(3, { part: `d${i}`, pin: 'k' }, { part: `b${i}`, pin: 'minus' });
    }
    const versions = { formatVersion: 1, minReaderVersion: 1 };
    localStorage.setItem('anu:project:Big', JSON.stringify({ 'anu.json': JSON.stringify({ format: 'anu-project', ...versions, id: 'big', name: 'Big' }), 'circuit.json': JSON.stringify({ ...versions, parts, wires }) }));
  });
  await lab.command('open').click();
  await page.getByRole('button', { name: 'Big' }).click();
  await lab.counts(301, 300);
  await lab.power(true);
  // Processor time and not time on the clock, so a busy computer does not fail the test.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const busy = async (): Promise<number> => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value * 1000;
  const cost = async (work: () => Promise<void>): Promise<number> => {
    const count = await page.evaluateHandle(() => {
      const c = { frames: 0, on: true };
      const next = (): void => {
        c.frames++;
        if (c.on) requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
      return c;
    });
    const before = await busy();
    await work();
    const spent = (await busy()) - before;
    return spent / (await count.evaluate((c) => ((c.on = false), c.frames)));
  };
  const steps = async (work: (i: number) => Promise<void>): Promise<void> => {
    for (let i = 0; i < 15; i++) await work(i);
  };
  const running = await cost(() => steps((i) => lab.point([60 + i / 2, 40])));
  await page.keyboard.down('Space');
  await page.mouse.down();
  const moving = await cost(() => steps((i) => page.mouse.move(900 - i * 10, 300 - i)));
  await page.mouse.up();
  await page.keyboard.up('Space');
  await page.keyboard.press('f');
  await lab.point([5, 0]);
  await page.mouse.down();
  const dragging = await cost(() => steps((i) => lab.point([5 + i, i / 4])));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  console.log(`300 parts, processor time for each frame: live ${running.toFixed(1)} ms, moving the page ${moving.toFixed(1)} ms, dragging a part ${dragging.toFixed(1)} ms`);
  // Without a graphics card, as in this test, everything is drawn by the processor. 16.7 ms is one frame at 60 Hz.
  expect(running).toBeLessThan(16);
  expect(moving).toBeLessThan(16);
  expect(dragging).toBeLessThan(33);
});

test('a simulation that cannot keep up says so in full on a wide window and in short on a narrow one, never cut off', async ({ lab, page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await lab.example('led');
  await lab.power(true);
  await page.getByLabel('Speed').selectOption('10');
  const [long, short] = [page.locator('.slow'), page.locator('.slow-short')];
  await expect(long).toHaveText('Running at 40 % of the chosen speed');
  /** Whether all of its text is on the screen, inside the bar. */
  const whole = (note: typeof long): Promise<boolean> =>
    note.evaluate((el) => {
      const [box, bar] = [el.getBoundingClientRect(), el.closest('.run-bar')!.getBoundingClientRect()];
      return box.width > 20 && el.scrollWidth <= el.clientWidth && box.right <= bar.right + 0.5;
    });
  expect(await whole(long)).toBe(true);
  await expect(short).toBeHidden();
  expect(await cutOff(page)).toEqual([]);

  for (const [width, height] of [[1536, 864], [1366, 768], [1093, 614]] as const) {
    await page.setViewportSize({ width, height });
    await expect(short).toHaveText('Slow: 40 %');
    expect(await whole(short), `at ${width}`).toBe(true);
    // Still there for a screen reader, in full.
    await expect(long).toHaveText('Running at 40 % of the chosen speed');
    expect(await cutOff(page)).toEqual([]);
  }
  await page.getByLabel('Speed').selectOption('1');
  await expect(short).toBeHidden();
});

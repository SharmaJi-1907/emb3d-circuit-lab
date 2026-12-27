// The picture files that the app ships, and the sheet of all models that draws every part in 3D. A picture that is missing
// or empty fails.
import { expect, test, type Page } from '@playwright/test';

const shots = process.env.ANU_SHOTS;

/** What the pictures cost, for whoever reads the test's output. */
async function sayCosts(page: Page): Promise<void> {
  const costs = await page.evaluate(() => performance.getEntriesByName('anu-picture').map((m) => Math.round(m.duration)));
  const whole = await page.evaluate(() => Math.round(performance.now()));
  console.log(`pictures: ${costs.length} in ${whole} ms; first ${costs[0]} ms, longest ${Math.max(...costs)} ms, middle ${[...costs].sort((a, b) => a - b)[costs.length >> 1]} ms`);
}
const pages = (process.env.ANU_SHEET ?? '').split(' ').filter(Boolean);

test('the app shows a picture file for every part, clear at its rim, and draws nothing in 3D for it', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    const asked: string[] = [];
    Object.assign(window, { anu3d: asked });
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) {
      if (kind.startsWith('webgl')) asked.push(kind);
      return (context as (...all: unknown[]) => unknown).call(this, kind, ...more);
    } as typeof context;
  });
  await page.setViewportSize({ width: 1700, height: 1000 });
  await page.goto('sheet.html?shipped');
  await expect(page.locator('#sheet')).toHaveAttribute('data-left', '0', { timeout: 15_000 });
  const pictures = page.locator('#sheet img');
  expect(await pictures.count()).toBeGreaterThan(280);
  // A picture that is missing, of the wrong size, nearly empty, or cut off at its rim.
  const poor = await pictures.evaluateAll((all) =>
    (all as HTMLImageElement[])
      .filter((img) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
        const ctx = canvas.getContext('2d');
        if (img.dataset.drawn !== 'yes' || !ctx || canvas.width !== 240 || canvas.height !== 180) return true;
        ctx.drawImage(img, 0, 0);
        const dots = ctx.getImageData(0, 0, 240, 180).data;
        let [solid, rim] = [0, 0];
        for (let i = 3; i < dots.length; i += 4) {
          const [x, y] = [((i - 3) / 4) % 240, Math.floor((i - 3) / 4 / 240)];
          if ((dots[i] ?? 0) > 200) solid++;
          if (x === 0 || y === 0 || x === 239 || y === 179) rim = Math.max(rim, dots[i] ?? 0);
        }
        return solid < 400 || rim > 3;
      })
      .map((img) => img.alt),
  );
  expect(poor).toEqual([]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { anu3d: string[] }).anu3d)).toEqual([]);
  if (shots) await page.screenshot({ path: `${shots}/shipped.png`, fullPage: true });
});

test('the sheet draws every kind of part in 3D and shows something', async ({ page }) => {
  test.setTimeout(170_000);
  const errors: string[] = [];
  // An empty 3D canvas already makes this headless browser print the one line about ReadPixels: that one is let through.
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall due to ReadPixels') && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  // What must never happen is told apart here: asking the graphics card for a picture and waiting for it.
  await page.addInitScript(() => {
    const waited: string[] = [];
    Object.assign(window, { anuWaited: waited });
    const read = WebGL2RenderingContext.prototype.readPixels;
    WebGL2RenderingContext.prototype.readPixels = function (this: WebGL2RenderingContext, ...ask: unknown[]) {
      if (typeof ask[6] !== 'number') waited.push('readPixels into memory');
      return (read as (...all: unknown[]) => void).apply(this, ask);
    } as typeof read;
    const context = HTMLCanvasElement.prototype.getContext;
    const in3d = new WeakSet<HTMLCanvasElement>();
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) {
      if (kind.startsWith('webgl')) in3d.add(this);
      return (context as (...all: unknown[]) => unknown).call(this, kind, ...more);
    } as typeof context;
    const url = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (this: HTMLCanvasElement, ...ask: [string?, number?]) {
      if (in3d.has(this)) waited.push('toDataURL of a 3D canvas');
      return url.apply(this, ask);
    };
  });
  // Small pictures: where 3D is drawn by the processor, as in this test, each dot costs.
  await page.goto('sheet.html?kinds&size=100');
  await expect(page.locator('#sheet')).toHaveAttribute('data-left', '0', { timeout: 150_000 });
  const pictures = page.locator('#sheet img');
  expect(await pictures.count()).toBeGreaterThan(50);
  // A picture that is missing, or has nearly nothing in it that is not clear.
  const poor = await pictures.evaluateAll((all) =>
    (all as HTMLImageElement[])
      .filter((img) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
        const ctx = canvas.getContext('2d');
        if (img.dataset.drawn !== 'yes' || !ctx || !canvas.width) return true;
        ctx.drawImage(img, 0, 0);
        const dots = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let solid = 0;
        for (let i = 3; i < dots.length; i += 4) if ((dots[i] ?? 0) > 200) solid++;
        return solid < 150;
      })
      .map((img) => img.alt),
  );
  expect(poor).toEqual([]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { anuWaited: string[] }).anuWaited)).toEqual([]);
  await sayCosts(page);
});

// For looking at: ANU_SHEET="only=led,resistor&size=320 live&size=240" gives a picture of each of those pages.
for (const [i, ask] of pages.entries()) {
  test(`sheet ${i}: ${ask}`, async ({ page }) => {
    test.setTimeout(200_000);
    await page.setViewportSize({ width: 1640, height: 1000 });
    await page.goto(`sheet.html?${ask}`);
    await expect(page.locator('#sheet')).toHaveAttribute('data-left', '0', { timeout: 180_000 });
      await sayCosts(page);
    if (shots) await page.screenshot({ path: `${shots}/sheet-${i}.png`, fullPage: true });
  });
}

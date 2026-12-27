// The 3D breadboard. What stands where is read from the canvas's data, not from its dots; the pictures are for people.
import type { Locator, Page } from '@playwright/test';
import { expect, test, type Lab } from './lab.ts';

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });

/** Without a graphics card a picture of the bench takes a while, and the first one of a page several seconds. */
const SLOW = { timeout: 30_000 };
// One 3D page at a time, for the same reason.
test.describe.configure({ mode: 'default', timeout: 90_000 });

class Bench {
  readonly page: Page;
  readonly canvas: Locator;

  constructor(page: Page) {
    this.page = page;
    this.canvas = page.locator('.bench-canvas');
  }

  async view(name: 'Schematic' | 'Both' | '3D breadboard'): Promise<void> {
    await this.page.getByRole('button', { name, exact: true }).click();
    if (name !== 'Schematic') await expect(this.page.locator('.bench')).toHaveAttribute('data-state', 'ready', SLOW);
  }

  /** Waits until the parts stand on the bench and a picture of them is drawn. */
  async has(...ids: string[]): Promise<void> {
    for (const id of ids) await expect(this.canvas).toHaveAttribute('data-parts', new RegExp(`(^| )${id}@`), SLOW);
    await expect(this.canvas).toHaveAttribute('data-spots', new RegExp(`(^| )${ids[0]}=`), SLOW);
  }

  /** Where a part stands: `0:12c:0` is breadboard 0, column 12, row c, not turned. */
  async standOf(id: string): Promise<string> {
    const parts = (await this.canvas.getAttribute('data-parts')) ?? '';
    return parts.split(' ').find((p) => p.startsWith(`${id}@`))?.slice(id.length + 1) ?? '';
  }

  /** Where the middle of a part is in the window. */
  async spot(id: string): Promise<{ x: number; y: number }> {
    const [box, spots] = [await this.canvas.boundingBox(), (await this.canvas.getAttribute('data-spots')) ?? ''];
    const [x = 0, y = 0] = (spots.split(' ').find((s) => s.startsWith(`${id}=`)) ?? '').slice(id.length + 1).split(',').map(Number);
    return { x: (box?.x ?? 0) + x, y: (box?.y ?? 0) + y };
  }
}

async function open(lab: Lab, page: Page, example: string): Promise<Bench> {
  const bench = new Bench(page);
  await lab.example(example);
  await bench.view('3D breadboard');
  return bench;
}

test('an example stands on the breadboard, joined with jumper wires', async ({ lab, page }) => {
  const bench = await open(lab, page, 'led');
  await bench.has('resistor', 'led', 'battery');
  await expect(bench.canvas).toHaveAttribute('data-boards', '1');
  // The battery lies beside the breadboard; the resistor and the LED have their legs in it.
  expect(await bench.standOf('resistor')).toMatch(/^0:\d+[a-j]:[0-3]$/);
  expect(await bench.standOf('battery')).toMatch(/^-?\d+,-?\d+:[0-3]$/);
  expect(Number(await bench.canvas.getAttribute('data-wires'))).toBeGreaterThan(1);
  // A picture that stays is drawn with at least two dots for each dot of the screen, so its edges are smooth.
  await expect.poll(async () => Number(await bench.canvas.getAttribute('data-dots')), SLOW).toBeGreaterThanOrEqual(2);
  // The ground sign exists in the drawing only.
  expect(await bench.standOf('ground')).toBe('');
  await shot(page, 'bench-led-dark');
  const drawn = Number(await bench.canvas.getAttribute('data-drawn'));
  await lab.command('theme').click();
  await expect.poll(async () => Number(await bench.canvas.getAttribute('data-drawn')), SLOW).toBeGreaterThan(drawn);
  await shot(page, 'bench-led-light');
  await bench.view('Both');
  await shot(page, 'bench-both-light');
});

for (const [example, parts] of [['uno-blink', ['uno', 'led']], ['blinker', ['timer']], ['uno-chaser', ['uno']]] as const) {
  test(`the example ${example} is on the breadboard in both views`, async ({ lab, page }) => {
    const bench = await open(lab, page, example);
    await bench.has(...parts);
    await expect(page.locator('.bench-problem')).toBeEmpty();
    await expect.poll(async () => Number(await bench.canvas.getAttribute('data-dots')), SLOW).toBeGreaterThanOrEqual(2);
    await shot(page, `bench-${example}-3d`);
    await bench.view('Both');
    await expect.poll(async () => Number(await bench.canvas.getAttribute('data-dots')), SLOW).toBeGreaterThanOrEqual(2);
    await shot(page, `bench-${example}-both`);
  });
}

test('a part picked on the breadboard is picked in the drawing, and the other way round', async ({ lab, page }) => {
  const bench = await open(lab, page, 'led');
  await bench.view('Both');
  await bench.has('resistor', 'led');
  const resistor = await bench.spot('resistor');
  await page.mouse.move(resistor.x, resistor.y);
  await expect(page.locator('.bench-tip')).toContainText('R1 · Resistor', SLOW);
  await page.mouse.click(resistor.x, resistor.y);
  await expect(bench.canvas).toHaveAttribute('data-marks', 'resistor=pick', SLOW);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R1');
  await lab.click([10, 4]);
  await expect(bench.canvas).toHaveAttribute('data-marks', 'led=pick', SLOW);
  await shot(page, 'bench-both-dark');
  // A click on the table picks nothing.
  const box = await bench.canvas.boundingBox();
  await page.mouse.click((box?.x ?? 0) + 6, (box?.y ?? 0) + (box?.height ?? 0) - 6);
  await expect(bench.canvas).toHaveAttribute('data-marks', '', SLOW);
});

test('the LED glows on the breadboard while the power is on', async ({ lab, page }) => {
  const bench = await open(lab, page, 'led');
  await bench.has('led');
  await expect(bench.canvas).toHaveAttribute('data-glow', '');
  await bench.view('Both');
  await lab.power(true);
  await expect(bench.canvas).toHaveAttribute('data-glow', /led=(0\.[1-9]\d|1\.00)/, SLOW);
  await shot(page, 'bench-glow-dark');
  await lab.power(false);
  await expect(bench.canvas).toHaveAttribute('data-glow', '', SLOW);
});

test('a part is dragged to other holes in one undo step, and nothing is joined differently', async ({ lab, page }) => {
  const bench = await open(lab, page, 'led');
  await bench.view('Both');
  await bench.has('resistor', 'led');
  const [before, from] = [await bench.standOf('resistor'), await bench.spot('resistor')];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 70, from.y, { steps: 8 });
  await expect(bench.canvas).toHaveAttribute('data-marks', /resistor=(allowed|refused)/, SLOW);
  await page.mouse.up();
  await expect.poll(() => bench.standOf('resistor'), SLOW).not.toBe(before);
  const moved = await bench.standOf('resistor');
  expect(moved).toMatch(/^0:\d+[a-j]:[0-3]$/);
  await lab.counts(4, 4);
  await lab.command('undo').click();
  await expect.poll(() => bench.standOf('resistor'), SLOW).toBe(before);
  await lab.command('redo').click();
  await expect.poll(() => bench.standOf('resistor'), SLOW).toBe(moved);
  await lab.command('bench-tidy').click();
  await expect.poll(() => bench.standOf('resistor'), SLOW).toBe(before);
});

test('the view turns with the keys and comes back with "show everything", and draws nothing while nothing changes', async ({ lab, page }) => {
  const bench = await open(lab, page, 'led');
  await bench.has('resistor');
  const start = await bench.canvas.getAttribute('data-eye');
  await bench.canvas.focus();
  await page.keyboard.press('ArrowRight');
  await expect(bench.canvas).not.toHaveAttribute('data-eye', start ?? '', SLOW);
  await lab.command('bench-3d').click();
  await expect(bench.canvas).toHaveAttribute('data-eye', start ?? '', SLOW);
  await lab.command('bench-top').click();
  await expect(bench.canvas).toHaveAttribute('data-eye', /^0,0,/, SLOW);
  // Once the view has come to rest, frames go by and no picture is drawn.
  const drawnInTwoFrames = (): Promise<number> =>
    bench.canvas.evaluate(async (canvas) => {
      const before = Number(canvas.dataset.drawn);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return Number(canvas.dataset.drawn) - before;
    });
  await expect.poll(drawnInTwoFrames, SLOW).toBe(0);
});

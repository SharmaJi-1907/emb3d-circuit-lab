import { expect, test as base, type Locator, type Page } from '@playwright/test';

type Place = readonly [x: number, y: number];

/** The circuit lab as a user sees it: positions are squares on the page. */
export class Lab {
  readonly page: Page;
  readonly canvas: Locator;
  /** The text of the code editor. It lies in a shadow root, which these locators look into. */
  readonly code: Locator;

  constructor(page: Page) {
    this.page = page;
    this.canvas = page.getByRole('application');
    this.code = page.locator('.cm-content');
  }

  /** A button of the rail. `Circuit` is the old name of the Design screen. */
  screen(name: 'Design' | 'Circuit' | 'Library' | 'Code' | 'Learn' | 'Ask'): Locator {
    return this.page.locator('.screens').getByRole('button', { name: name === 'Circuit' ? 'Design' : name, exact: true });
  }

  /** Opens a tab of the drawer under the drawing, if it is not open yet. */
  async drawer(id: 'scope' | 'serial' | 'warnings'): Promise<void> {
    const tab = this.page.locator(`[data-drawer="${id}"]`);
    if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
    await expect(this.page.locator(`#drawer-${id}`)).toBeVisible();
  }

  /** Schematic, Both or the 3D breadboard. */
  async view(name: 'schematic' | 'both' | 'bench'): Promise<void> {
    await this.page.locator(`.view-switch [data-view="${name}"]`).click();
    await expect(this.page.locator('.views')).toHaveAttribute('data-view', name);
  }

  async openCode(): Promise<void> {
    await this.screen('Code').click();
    await expect(this.code).toBeVisible();
  }

  /** Replaces the whole text of the file that is shown, as a paste does. */
  async writeCode(text: string): Promise<void> {
    await this.code.click();
    await this.page.keyboard.press('Control+a');
    await this.code.evaluate((el, pasted) => {
      const clipboard = new DataTransfer();
      clipboard.setData('text/plain', pasted);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
    }, text);
  }

  codeText(): Promise<string> {
    return this.code.evaluate((el) => [...el.querySelectorAll('.cm-line')].map((line) => line.textContent).join('\n'));
  }

  async open(sim = 'fake'): Promise<void> {
    await this.page.goto(`index.html?sim=${sim}`);
    await expect(this.canvas).toHaveAttribute('data-view', /,/);
  }

  /** Where a place on the page is on the screen. */
  at([x, y]: Place): Promise<{ x: number; y: number }> {
    return this.canvas.evaluate(
      (canvas, at) => {
        const [vx = 0, vy = 0, scale = 1] = canvas.dataset.view!.split(',').map(Number);
        const box = canvas.getBoundingClientRect();
        return { x: box.x + vx + at.x * scale, y: box.y + vy + at.y * scale };
      },
      { x, y },
    );
  }

  async point(to: Place, steps = 1): Promise<void> {
    const p = await this.at(to);
    await this.page.mouse.move(p.x, p.y, { steps });
  }

  async click(at: Place, modifiers: ('Shift' | 'Control')[] = []): Promise<void> {
    await this.point(at);
    for (const m of modifiers) await this.page.keyboard.down(m);
    await this.page.mouse.down();
    await this.page.mouse.up();
    for (const m of modifiers) await this.page.keyboard.up(m);
  }

  async drag(from: Place, to: Place): Promise<void> {
    await this.point(from);
    await this.page.mouse.down();
    await this.point(to, 6);
    await this.page.mouse.up();
  }

  part(type: string): Locator {
    return this.page.locator(`[data-part="${type}"]`);
  }

  /** Click in the list, then click on the page. */
  async place(type: string, at: Place, turns = 0): Promise<void> {
    await this.part(type).click();
    await this.point(at);
    for (let i = 0; i < turns; i++) await this.page.keyboard.press('r');
    await this.click(at);
  }

  command(id: string): Locator {
    return this.page.locator(`[data-command="${id}"]:visible`).first();
  }

  /** Starts an example from the Learn screen, which opens it on the Design screen. */
  async example(id: string): Promise<void> {
    await this.screen('Learn').click();
    await this.page.locator(`[data-example="${id}"]`).click();
    await expect(this.canvas).toBeVisible();
  }

  async power(on: boolean): Promise<void> {
    await this.command('power').click();
    await expect(this.page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', String(on));
    if (on) await expect(this.page.locator('.legend')).toBeVisible();
  }

  /** A live reading in the details panel: `volts`, `amps`, `glow`. */
  reading(name: string): Locator {
    return this.page.locator(`.inspector [data-reading="${name}"]`);
  }

  async counts(parts: number, wires: number): Promise<void> {
    const name = parts === 0 ? 'Circuit, empty page' : `Circuit with ${parts} ${parts === 1 ? 'part' : 'parts'} and ${wires} ${wires === 1 ? 'wire' : 'wires'}`;
    await expect(this.canvas).toHaveAccessibleName(name);
  }

  /** How much is painted on the live layer round a place: 0 is nothing. */
  async paint(at: Place, layer = '.page-live'): Promise<number[]> {
    const p = await this.at(at);
    return this.page.locator(layer).evaluate((canvas: HTMLCanvasElement, { x, y }) => {
      const r = canvas.getBoundingClientRect();
      // Read from a copy: the browser complains when a canvas on the screen is read again and again.
      const copy = new OffscreenCanvas(1, 1).getContext('2d')!;
      copy.drawImage(canvas, Math.floor((x - r.left) * devicePixelRatio), Math.floor((y - r.top) * devicePixelRatio), 1, 1, 0, 0, 1, 1);
      return [...copy.getImageData(0, 0, 1, 1).data];
    }, p);
  }

  /** How many dots in a box of the page are painted in another colour than the box's first corner: 0 is an empty box. */
  async ink(from: Place, to: Place, layer = '.page-still'): Promise<number> {
    const [a, b] = [await this.at(from), await this.at(to)];
    return this.page.locator(layer).evaluate(
      (canvas: HTMLCanvasElement, box) => {
        const r = canvas.getBoundingClientRect();
        const k = devicePixelRatio;
        const [w, h] = [Math.max(1, Math.round((box.right - box.left) * k)), Math.max(1, Math.round((box.bottom - box.top) * k))];
        const copy = new OffscreenCanvas(w, h).getContext('2d')!;
        copy.drawImage(canvas, Math.floor((box.left - r.left) * k), Math.floor((box.top - r.top) * k), w, h, 0, 0, w, h);
        const dots = copy.getImageData(0, 0, w, h).data;
        let painted = 0;
        for (let i = 4; i < dots.length; i += 4) if ([0, 1, 2, 3].some((c) => Math.abs(dots[i + c]! - dots[c]!) > 40)) painted++;
        return painted;
      },
      { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) },
    );
  }

  /** Battery, resistor and LED in a ring, with a ground, all with the mouse. */
  async buildLedCircuit(): Promise<void> {
    await this.place('battery', [-8, 0]);
    await this.place('resistor', [-3, -4]);
    await this.place('led', [2, 0], 1);
    await this.place('ground', [-8, 4]);
    await this.drag([-8, -2], [-5, -4]);
    await this.drag([-1, -4], [2, -2]);
    await this.drag([2, 2], [-8, 2]);
    await this.drag([-8, 4], [-8, 2]);
    await this.counts(4, 4);
  }
}

/**
 * Chrome says this about every 3D canvas when the computer has no graphics card, also about an empty one on a page with
 * none of our code. It comes from Chrome and not from Anu, so it is the one warning that is let through.
 */
export const CHROME_OWN = /GPU stall due to ReadPixels/;

/** Every test fails when the window reports an error, also one that nobody would see. */
export const test = base.extend<{ lab: Lab; firstView: 'schematic' | 'own' }>({
  // Drawing 3D without a graphics card is slow, so a test that is not about the breadboard starts with the schematic
  // alone. `own` is what a new user gets.
  firstView: ['schematic', { option: true }],
  lab: async ({ page, firstView }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !CHROME_OWN.test(m.text())) errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
    if (firstView === 'schematic') {
      await page.addInitScript(() => {
        // Once for each tab: what a test chooses later has to last through a reload.
        if (sessionStorage.getItem('anu-test:view')) return;
        sessionStorage.setItem('anu-test:view', 'set');
        localStorage.setItem('anu:view', JSON.stringify({ view: 'schematic' }));
      });
    }
    const lab = new Lab(page);
    await lab.open();
    await use(lab);
    expect(errors).toEqual([]);
  },
});
export { expect };

/**
 * How often to look at something that blinks once a second. By itself Playwright looks once a second too, and may then see
 * the same half of every blink until its time is up.
 */
export const BLINKING = { intervals: [130] };

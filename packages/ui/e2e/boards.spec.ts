// The Library screen: boards, chips and parts in 3D, with their pins and data sheets.
// What the 3D picture shows is read from what the model says about itself (the `data-` values of its canvas), never from the colour of dots.
import type { Locator, Page } from '@playwright/test';
import { BOARDS } from '@anu/boards';
import { expect as quickExpect, test } from './lab.ts';

// The tests draw 3D without a graphics card, which is slow, and slower still when other tests run beside them.
const expect = quickExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

/** Of the boards that run no programs in Anu, the one with the longest name. */
const INFORMATION = BOARDS.filter((b) => b.virtual === 'information').reduce((a, b) => (b.name.length > a.name.length ? b : a));

const stage = (page: Page): Locator => page.locator('.board-stage');
const model = (page: Page): Locator => page.locator('.board-canvas');
const row = (page: Page, pin: string): Locator => page.locator(`.board-table tr[data-pin="${pin}"]`);
const rows = (page: Page): Locator => page.locator('.board-table tr[data-pin]');
const details = (page: Page): Locator => page.locator('.board-info');
const filter = (page: Page, id: string): Locator => page.locator(`.board-filter[data-filter="${id}"]`);
const reading = (page: Page, name: string): Locator => page.locator(`.board-info [data-reading="${name}"]:visible`);
/** What is said about the picked pin, under the table. */
const card = (page: Page): Locator => page.locator('.board-pin-card');
const tab = (page: Page, name: string): Locator => details(page).getByRole('tab', { name, exact: true });
const inList = (page: Page, id: string): Locator => page.locator(`.item[data-item="${id}"]`);

async function openBoards(page: Page, view: '3d' | 'flat' = '3d', sheet = 'Pins'): Promise<void> {
  await page.locator('.screens').getByRole('button', { name: 'Library', exact: true }).click();
  await expect(stage(page)).toHaveAttribute('data-view', view);
  if (view === '3d') await expect(model(page)).toHaveAttribute('data-drawn', /\d/);
  await tab(page, sheet).click();
}

/** Where the camera is: degrees round the board, degrees down from straight above, and how far away in mm. */
async function eye(page: Page): Promise<[around: number, tilt: number, distance: number]> {
  const [around = 0, tilt = 0, distance = 0] = ((await model(page).getAttribute('data-eye')) ?? '').split(',').map(Number);
  return [around, tilt, distance];
}

/** Where the picked pin is on the screen. */
async function markedAt(page: Page): Promise<{ x: number; y: number }> {
  await expect(model(page)).toHaveAttribute('data-marked-at', /\d+,\d+/);
  const [x = 0, y = 0] = (await model(page).getAttribute('data-marked-at'))!.split(',').map(Number);
  const box = (await model(page).boundingBox())!;
  return { x: box.x + x, y: box.y + y };
}

/** Lets the window draw this many times, which is how "nothing more happens" is seen without waiting a fixed time. */
const frames = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        const step = (left: number): void => void (left ? requestAnimationFrame(() => step(left - 1)) : done());
        step(n);
      }),
    count,
  );

/** What of the screen is not wholly in the window, or is wider than its place. */
function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wrong: string[] = [];
    const name = (el: Element): string => `${el.tagName}.${el.getAttribute('class')} ${el.textContent?.slice(0, 30)}`;
    for (const el of document.querySelectorAll('.boards button, .boards input, .boards h2, .board-canvas, .board-flat, .board-note, .board-why, .board-keys')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.scroll')) continue;
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) wrong.push(`outside: ${name(el)}`);
    }
    for (const el of document.querySelectorAll('.board-bar, .library-list, .library-list > .scroll, .item-sections, .board-head, .sheet-tabs, .board-pins, .board-filters, .board-pins > .scroll, .board-pin-card, .sheet-body > .scroll, .board-stage'))
      if (el.scrollWidth > el.clientWidth + 1) wrong.push(`too wide: ${name(el)} ${el.scrollWidth} > ${el.clientWidth}`);
    // The picture that is shown, in 3D or flat, keeps room to be looked at.
    const picture = [...document.querySelectorAll('.board-canvas, .board-flat')].map((el) => el.getBoundingClientRect()).find((r) => r.width > 0);
    if (!picture || picture.width < 300 || picture.height < 300) wrong.push(`the picture is small: ${picture?.width} × ${picture?.height}`);
    return wrong;
  });
}

/** Contrast of every piece of text of the screen against what is behind it. */
function lowContrast(page: Page): Promise<string[]> {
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
    const walker = document.createTreeWalker(document.querySelector('.boards')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (!node.textContent?.trim() || !el.checkVisibility() || el.closest('.unseen, [aria-disabled=true], option, svg')) continue;
      let behind: Element | null = el;
      while (behind && rgba(getComputedStyle(behind).backgroundColor)[3]! < 250) behind = behind.parentElement;
      const [a, b] = [light(rgba(getComputedStyle(el).color)), light(rgba(getComputedStyle(behind ?? document.body).backgroundColor))];
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (contrast < 4.5) wrong.add(`${contrast.toFixed(1)}: ${node.textContent.trim().slice(0, 40)}`);
    }
    return [...wrong];
  });
}

test('the Library opens on the Arduino Uno, in 3D, with its data sheet and all its pins', async ({ lab, page }) => {
  await lab.counts(0, 0);
  // Three.js is only fetched when the screen is opened.
  const fetched: string[] = [];
  page.on('request', (r) => fetched.push(r.url()));
  await openBoards(page, '3d', 'About');
  expect(fetched.some((url) => /view3d/.test(url))).toBe(true);
  await expect(model(page)).toHaveAttribute('data-board', 'uno');
  expect(Number(await model(page).getAttribute('data-pieces'))).toBeGreaterThan(100);
  await expect(page.getByRole('application', { name: '3D model of the Arduino Uno R3' })).toBeVisible();
  await expect(inList(page, 'uno')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.item[aria-current=true]')).toHaveCount(1);
  for (const [group, id] of [['Arduino', 'nano'], ['ESP', 'esp32-devkit-v1'], ['Logic chips', '74hc08'], ['Basic parts', 'resistor']] as const)
    await expect(page.locator('.library-list').getByRole('region', { name: group, exact: true }).locator(`[data-item="${id}"]`)).toHaveCount(1);
  await expect(page.locator('.board-badge')).toHaveText('Runs programs');
  await expect(page.locator('.board-note')).toBeHidden();
  // Nothing is picked yet: the details tell about the whole board, with what is only estimated.
  await expect(details(page).locator('h2')).toHaveText('Arduino Uno R3');
  await expect(details(page)).toContainText('Programs run on this board inside Anu.');
  await expect(details(page).locator('.board-languages')).toHaveText('It can be programmed in Arduino C++, C++, C or Assembly.');
  await expect(details(page).getByRole('heading', { name: 'Estimated, not measured' })).toBeVisible();
  // What people ask for first stands at the top.
  await expect(details(page).locator('.key-facts')).toContainText('20 mA at most');
  await tab(page, 'Sources').click();
  await expect(details(page).locator('.board-sources li').first()).toContainText(/\w/);
  await expect(details(page).locator('.board-url').first()).toBeVisible();
  await tab(page, 'Pins').click();
  await expect(rows(page)).toHaveCount(32);
  await expect(page.locator('.board-count')).toHaveText('32 pins');
  await expect(card(page)).toBeHidden();
  await expect(model(page)).toHaveAttribute('data-marked-at', '');
});

test('the table, the details and the model always show the same pin', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  await row(page, 'd13').getByRole('button').click();
  await expect(row(page, 'd13')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(1);
  await expect(card(page).locator('h3').first()).toHaveText('13');
  await expect(details(page)).toContainText('On the chip it is PB5.');
  await expect(details(page)).toContainText('20 mA at most');
  await expect(details(page).locator('.board-warning')).toContainText('L light');
  const first = await markedAt(page);
  // Screen readers are told the pin in words.
  await expect(page.locator('[aria-live=polite]').first()).toContainText('13: digital, chip pin PB5.');

  // Another pin from the table: the mark on the model goes with it.
  await row(page, 'a0').getByRole('button').click();
  await expect(card(page).locator('h3').first()).toHaveText('A0');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(1);
  expect(await markedAt(page)).not.toEqual(first);

  // From straight above, a click on the model where pin 13 is picks it in the table and in the details.
  await lab.command('board-top').click();
  await expect(model(page)).toHaveAttribute('data-eye', /^0,0,/);
  await row(page, 'd13').getByRole('button').click();
  const at = await markedAt(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);
  await expect(card(page)).toBeHidden();
  await expect(model(page)).toHaveAttribute('data-marked-at', '');
  await page.mouse.move(at.x, at.y);
  await expect(page.locator('.board-tip')).toContainText('13: digital');
  await expect(row(page, 'd13')).toHaveAttribute('data-pointed', 'true');
  await page.mouse.down();
  await page.mouse.up();
  await expect(row(page, 'd13')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'd13').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page).locator('h3').first()).toHaveText('13');
  expect(await markedAt(page)).toEqual(at);
  // The same click again lets the pin go.
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);
});

test('the pins are found by a word and by what they can do', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const counts = { all: 32, power: 4, ground: 3, digital: 22, analog: 8, pwm: 6, i2c: 4, spi: 4 };
  for (const [id, count] of Object.entries(counts)) {
    await filter(page, id).click();
    await expect(filter(page, id)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.board-filter[aria-pressed=true]')).toHaveCount(1);
    await expect(filter(page, id)).toContainText(String(count));
    await expect(rows(page)).toHaveCount(count);
  }
  await filter(page, 'pwm').click();
  await expect(rows(page).locator('button')).toHaveText(['~3', '~5', '~6', '~9', '~10', '~11']);
  await expect(page.locator('.board-count')).toHaveText('6 of 32 pins');
  // A word narrows what the filter left, and says so when nothing is left.
  await page.locator('#board-search').fill('oc1a');
  await expect(rows(page).locator('button')).toHaveText(['~9']);
  await page.locator('#board-search').fill('sda');
  await expect(page.locator('.board-table')).toContainText('No pin fits.');
  await filter(page, 'all').click();
  await expect(rows(page).locator('button')).toHaveText(['A4', 'SDA']);
  // A pin picked on the model that the table hides: the table shows all pins again, so it has the pin.
  await page.locator('#board-search').fill('');
  await filter(page, 'power').click();
  await lab.command('board-top').click();
  await expect(model(page)).toHaveAttribute('data-eye', /^0,0,/);
  await page.keyboard.press('n');
  await expect(rows(page).and(page.locator('[aria-selected=true]'))).toHaveCount(1);
  const at = await markedAt(page);
  await page.keyboard.press('Escape');
  await page.locator('#board-search').fill('aref');
  await expect(rows(page)).toHaveCount(0);
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(1);
  await expect(page.locator('#board-search')).toHaveValue('');
  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'true');
});

test('the board is turned, zoomed and moved with the mouse, and a drag picks nothing', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const start = await eye(page);
  const box = (await model(page).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await eye(page))[0]).not.toBe(start[0]);
  const turned = await eye(page);
  expect(turned[1]).not.toBe(start[1]);
  expect(turned[2]).toBe(start[2]);
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);
  // The wheel comes closer and goes away again, between limits.
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await eye(page))[2]).toBeLessThan(turned[2]);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 1200);
  await expect.poll(async () => (await eye(page))[2]).toBeGreaterThan(turned[2]);
  const far = (await eye(page))[2];
  await page.mouse.wheel(0, 1200);
  await frames(page, 4);
  expect((await eye(page))[2]).toBe(far);
  // Shift and drag moves the board: a pin goes along on the screen, and the camera keeps its angles.
  await lab.command('board-whole').click();
  await expect.poll(() => eye(page)).toEqual(start);
  await row(page, 'd7').getByRole('button').click();
  const before = await markedAt(page);
  await page.mouse.move(x, y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => Math.round((await markedAt(page)).x - before.x)).toBeGreaterThan(40);
  expect(await eye(page)).toEqual(start);
  // "Whole" brings everything back.
  await lab.command('board-whole').click();
  await expect.poll(() => markedAt(page)).toEqual(before);
});

test('everything works from the keyboard alone', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const start = await eye(page);
  // The views.
  await page.keyboard.press('t');
  await expect(model(page)).toHaveAttribute('data-eye', /^0,0,/);
  await page.keyboard.press('f');
  await expect(model(page)).toHaveAttribute('data-eye', /^0,90,/);
  await page.keyboard.press('s');
  await expect(model(page)).toHaveAttribute('data-eye', /^90,90,/);
  await page.keyboard.press('u');
  await expect(model(page)).toHaveAttribute('data-eye', /^0,180,/);
  // On the tabs of the data sheet, Home goes to the first tab. Everywhere else it shows the whole model.
  await page.keyboard.press('Home');
  await expect(tab(page, 'About')).toBeFocused();
  await expect(model(page)).toHaveAttribute('data-eye', /^0,180,/);
  await tab(page, 'Pins').click();
  await model(page).focus();
  await page.keyboard.press('Home');
  await expect.poll(() => eye(page)).toEqual(start);
  await page.keyboard.press('+');
  await expect.poll(async () => (await eye(page))[2]).toBeLessThan(start[2]);
  await page.keyboard.press('-');
  await expect.poll(async () => (await eye(page))[2]).toBe(start[2]);
  // The arrow keys turn the model when it has the focus.
  await model(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await eye(page))[0]).not.toBe(start[0]);
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await eye(page))[1]).not.toBe(start[1]);
  await page.keyboard.press('0');
  await expect.poll(() => eye(page)).toEqual(start);

  // N goes through the pins, Shift+N goes back, Escape lets go.
  await page.keyboard.press('n');
  await expect(row(page, 'd0')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('n');
  await expect(row(page, 'd1')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Shift+N');
  await expect(row(page, 'd0')).toHaveAttribute('aria-selected', 'true');
  await expect(card(page).locator('h3').first()).toHaveText('RX 0');
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);

  // "/" goes to the search of the Library, and Enter shows the first thing found.
  await page.keyboard.press('/');
  await expect(page.locator('#library-search')).toBeFocused();
  await page.keyboard.type('nano');
  await page.keyboard.press('Enter');
  await expect(model(page)).toHaveAttribute('data-board', 'nano');
  // The arrow keys go through what is found.
  await page.keyboard.press('Control+a');
  await page.keyboard.type('arduino uno');
  await page.keyboard.press('ArrowDown');
  await expect(inList(page, 'uno')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(model(page)).toHaveAttribute('data-board', 'uno');
  await expect.poll(() => eye(page)).toEqual(start);
  // Letters typed into a search are words, not views.
  await page.locator('#board-search').focus();
  await page.keyboard.type('reset');
  await expect(rows(page).locator('button')).toHaveText(['RESET']);
  expect(await eye(page)).toEqual(start);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(rows(page)).toHaveCount(32);

  // The table takes one Tab stop. The arrow keys go through its pins and show each one at once.
  await rows(page).first().getByRole('button').focus();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'd1').getByRole('button')).toBeFocused();
  await expect(row(page, 'd1')).toHaveAttribute('aria-selected', 'true');
  await expect(card(page).locator('h3').first()).toHaveText('TX 1');
  await page.keyboard.press('End');
  await expect(rows(page).last().getByRole('button')).toBeFocused();
  await expect(rows(page).last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(row(page, 'd0').getByRole('button')).toBeFocused();
  expect(await page.locator('.board-table button[tabindex="0"]').count()).toBe(1);
  // Home in the table went to the first pin, and did not turn the model as well.
  expect(await eye(page)).toEqual(start);
  await page.keyboard.press('Enter');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);

  // The buttons that look at the board say their key.
  await expect(lab.command('board-top')).toHaveAttribute('title', /\(T\)/);
});

test('a screen reader finds everything in the table and the details', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const table = page.getByRole('table', { name: 'The pins' });
  await expect(table.getByRole('columnheader')).toHaveText(['Pin', 'Kind', 'Chip', 'Can do']);
  await expect(table.getByRole('rowheader')).toHaveCount(32);
  // What a pin is stands in words: its kind is never told by colour alone, and a warning has its text.
  await expect(row(page, 'd13')).toContainText('Digital');
  await expect(row(page, 'd13')).toContainText('PB5');
  await expect(row(page, 'd13')).toContainText('Warning: Also works the L light on the board.');
  await expect(row(page, 'gnd1')).toContainText('Ground');
  await table.getByRole('button', { name: '~9', exact: true }).click();
  await expect(table.getByRole('button', { pressed: true })).toHaveText('~9');
  await expect(page.locator('[aria-live=polite]').first()).toContainText('~9: digital, chip pin PB1.');
  await expect(card(page).getByRole('heading', { name: 'Can do' })).toBeVisible();
  await expect(card(page).getByRole('heading', { name: 'Limits' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Show these pins' }).getByRole('button', { pressed: true })).toContainText('All');
  await expect(page.getByRole('group', { name: 'Look at it' }).getByRole('button')).toHaveText(['Top', 'Front', 'Back', 'Side', 'Below', 'Names']);
  // The names over the picture say what the table says already.
  await expect(page.locator('.pin-labels')).toHaveAttribute('aria-hidden', 'true');
  // The parts of the data sheet are tabs, and the arrow keys go through them.
  await tab(page, 'Pins').press('ArrowRight');
  await expect(details(page).getByRole('tab', { selected: true })).toBeFocused();
  await expect(tab(page, 'Pins')).toHaveAttribute('aria-selected', 'false');
  await expect(details(page).getByRole('tabpanel')).toHaveCount(1);
  await page.keyboard.press('Home');
  await expect(tab(page, 'About')).toBeFocused();
  await expect(details(page).getByRole('tabpanel', { name: 'About' })).toBeVisible();
});

test('the model is drawn again only when something changes', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const drawn = async (): Promise<number> => Number(await model(page).getAttribute('data-drawn'));
  /** The number of pictures once it has stopped going up. */
  const settled = async (): Promise<number> => {
    let last = -1;
    await expect
      .poll(async () => {
        const [was, now] = [last, await drawn()];
        last = now;
        await frames(page, 3);
        return now === was;
      })
      .toBe(true);
    return last;
  };
  const still = await settled();
  await frames(page, 30);
  expect(await drawn()).toBe(still);
  // The pointer over the bare table of the room changes nothing. Over a pin, its ring is drawn.
  await page.mouse.move(5, 5);
  await row(page, 'a3').hover();
  await expect.poll(drawn).toBeGreaterThan(still);
  const pointed = await settled();
  await row(page, 'a3').getByRole('button').click();
  await expect.poll(drawn).toBeGreaterThan(pointed);
  const picked = await settled();
  await frames(page, 30);
  expect(await drawn()).toBe(picked);
  // On another screen it rests, and it is right again when it comes back.
  await lab.screen('Circuit').click();
  await frames(page, 10);
  expect(await drawn()).toBe(picked);
  await openBoards(page);
  await expect(row(page, 'a3')).toHaveAttribute('aria-selected', 'true');
});

test('going from board to board lets go of what the last one needed', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  const choose = async (board: string): Promise<string> => {
    await inList(page, board).click();
    await expect(model(page)).toHaveAttribute('data-board', board);
    await page.keyboard.press('n');
    await markedAt(page);
    return (await model(page).getAttribute('data-memory'))!;
  };
  const first: string[] = [];
  for (const board of ['nano', 'esp32-devkit-v1', 'uno']) first.push(await choose(board));
  const pieces = Number(await model(page).getAttribute('data-pieces'));
  for (let round = 0; round < 2; round++) {
    const again: string[] = [];
    for (const board of ['nano', 'esp32-devkit-v1', 'uno']) again.push(await choose(board));
    expect(again).toEqual(first);
  }
  expect(Number(await model(page).getAttribute('data-pieces'))).toBe(pieces);
  // The other colours build the board anew, with the same pin still picked, and keep nothing of the old one either.
  const drawn = Number(await model(page).getAttribute('data-drawn'));
  await lab.command('theme').click();
  await expect.poll(async () => Number(await model(page).getAttribute('data-drawn'))).toBeGreaterThan(drawn);
  await expect(row(page, 'd0')).toHaveAttribute('aria-selected', 'true');
  await markedAt(page);
  const light: string[] = [];
  for (const board of ['nano', 'esp32-devkit-v1', 'uno']) light.push(await choose(board));
  expect(light).toEqual(first);
  // Each board has its own pins.
  await inList(page, 'nano').click();
  await expect(rows(page)).toHaveCount(30);
  await expect(row(page, 'a7')).toContainText('Analog');
  await expect(page.locator('.board-table tr[aria-selected=true]')).toHaveCount(0);
});

test('the board is added to the circuit from here, and found there', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page, '3d', 'About');
  await expect(details(page)).toContainText('The circuit has no Arduino Uno yet.');
  // "Show in the circuit" is only there once the board is.
  await expect(page.locator('[data-command="board-circuit"]:visible')).toHaveCount(0);
  await lab.command('board-add').click();
  await expect(page.locator('.message')).toHaveText('Arduino Uno is in the circuit now, as UNO1.');
  await expect(details(page).getByRole('heading', { name: 'Now, on UNO1 in the circuit' })).toBeVisible();
  await expect(reading(page, 'power')).toHaveText('Off');
  await expect(reading(page, 'program')).toContainText('None.');
  await lab.command('board-circuit').click();
  await lab.counts(1, 0);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('UNO1');
  // One Undo takes it away again, and the Library knows.
  await lab.command('undo').click();
  await lab.counts(0, 0);
  await openBoards(page);
  await expect(details(page)).toContainText('The circuit has no Arduino Uno yet.');
});

test('a pin picked on the board has a ring round it in the circuit, until something else is picked', async ({ lab, page }) => {
  await lab.place('arduino-uno', [0, 0]);
  await lab.counts(1, 0);
  // Beside pin D5, where nothing else is drawn.
  const ring = (): Promise<number> => lab.ink([5.45, 3.6], [6.4, 4.4], '.page-live');
  await openBoards(page);
  await row(page, 'd5').click();
  await lab.command('board-circuit').click();
  await lab.counts(1, 0);
  await expect.poll(ring).toBeGreaterThan(3);
  await page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/boards-pin-in-circuit.png` });
  // An empty place, on the side where no card floats over the page.
  await lab.click([-10, 6]);
  await expect.poll(ring).toBe(0);
  // The board is deleted and brought back while its pin is still picked on the other screen.
  await lab.click([0, 0]);
  await page.keyboard.press('Delete');
  await lab.command('undo').click();
  await expect.poll(ring).toBe(0);
  await openBoards(page);
  await expect(row(page, 'd5')).toHaveAttribute('aria-selected', 'true');
  await lab.command('board-circuit').click();
  await expect.poll(ring).toBeGreaterThan(3);
});

/** Pin 13 on and off, three times a second. The stand-in simulator acts this out. */
const BLINK = `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(300);
  digitalWrite(13, LOW);
  delay(300);
}
`;

test('with the board in the circuit, a pin shows its live voltage and current, and the L light blinks with the program', async ({ lab, page }) => {
  await lab.example('uno-blink');
  await lab.counts(5, 4);
  await lab.openCode();
  await lab.writeCode(BLINK);
  await page.keyboard.press('F5');
  await expect(page.locator('.results .running')).toContainText('Running on UNO1');
  await openBoards(page, '3d', 'About');
  await expect(model(page)).toHaveAttribute('data-board', 'uno');
  await expect(details(page).getByRole('heading', { name: 'Now, on UNO1 in the circuit' })).toBeVisible();
  await expect(reading(page, 'power')).toHaveText('On');
  await expect(reading(page, 'program')).not.toContainText('None');
  // The lights of the model follow the same frames as the Circuit screen: the green one stays on, the yellow one blinks.
  await expect(model(page)).toHaveAttribute('data-lights', /d13=1\.00 power=1\.00/);
  await expect(reading(page, 'light')).toHaveText('On');
  await expect(model(page)).toHaveAttribute('data-lights', /d13=0\.00 power=1\.00/);
  await expect(reading(page, 'light')).toHaveText('Off');

  await tab(page, 'Pins').click();
  // Pin 13 goes up and down, and says what it is joined to. Picking it picks the board in the circuit too.
  await row(page, 'd13').getByRole('button').click();
  await expect(reading(page, 'volts')).toHaveText(/\d (m|µ)?V$/);
  // The number is live: it changes as the program switches the pin.
  const volts = await reading(page, 'volts').innerText();
  await expect(reading(page, 'volts')).not.toHaveText(volts);
  await expect(reading(page, 'volts')).toHaveText(/\d (m|µ)?V$/);
  await expect(reading(page, 'amps')).toHaveText(/A$/);
  await expect(details(page)).toContainText(/Joined to .*R1/);
  // Another pin shows its own number: the supply pin has 5 volts.
  await row(page, '5v').getByRole('button').click();
  await expect(reading(page, 'volts')).toHaveText(/^5(\.0+)? V$/);
  // A pin that the part in the circuit does not have says so instead of showing numbers.
  await row(page, 'sda').getByRole('button').click();
  await expect(details(page)).toContainText('UNO1 in the circuit has no pin SDA.');
  await expect(reading(page, 'volts')).toHaveCount(0);

  // Power off from here: the lights go dark and the numbers go away.
  await row(page, 'd13').getByRole('button').click();
  await details(page).locator('[data-command=power]:visible').click();
  await expect(reading(page, 'power')).toHaveText('Off');
  await expect(reading(page, 'volts')).toHaveText('—');
  await expect(model(page)).toHaveAttribute('data-lights', /^(\S+=0\.00 ?)+$/);
  await lab.screen('Circuit').click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('UNO1');
});

test('a board that runs no programs says so and says what it is good for, and what a pin usually drives is not called a limit', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page, '3d', 'About');
  const state = details(page).locator('.board-state');
  // The micro:bit can only be looked at, and Anu has no pack to build programs for a real one.
  await inList(page, 'microbit-v2').click();
  await expect(model(page)).toHaveAttribute('data-board', 'microbit-v2');
  await expect(page.locator('.board-badge')).toHaveText('Information only');
  await expect(page.locator('.board-note')).toHaveText('Information only: it cannot be put into a circuit, and no program runs on it in Anu yet.');
  await expect(state).toHaveText('Information only: it cannot be put into a circuit, and no program runs on it in Anu yet.');
  await expect(details(page).locator('.board-languages')).toHaveText('Anu has no pack for this board yet, so it cannot build Arduino or C++ programs for a real one.');
  await expect(lab.command('board-add')).toHaveCount(0);
  // The Leonardo feeds a circuit, and a real one can be programmed.
  await inList(page, 'leonardo').click();
  await expect(page.locator('.board-badge')).toHaveText('Wiring only');
  await expect(page.locator('.board-note')).toHaveText('Wiring only: it feeds your circuit, but no program runs on this board in Anu yet.');
  await expect(state).toContainText('A real one can be programmed from the Code screen.');
  await expect(lab.command('board-add')).toBeVisible();
  await inList(page, 'esp32-devkit-v1').click();
  await tab(page, 'Pins').click();
  await expect(rows(page)).toHaveCount(30);
  await row(page, 'gpio32').getByRole('button').click();
  await expect(card(page)).toContainText('no hard limit');
  await expect(card(page)).toContainText('Espressif gives no limit for one pin.');
  await row(page, 'gpio34').getByRole('button').click();
  await expect(card(page).locator('.board-warning')).toContainText(/input/i);
  await row(page, 'vin').getByRole('button').click();
  await expect(card(page)).toContainText('No limit is confirmed');
  // On a board that runs programs there is no note.
  await inList(page, 'uno').click();
  await expect(page.locator('.board-note')).toBeHidden();
});

test('a chip shows its numbered pins in 3D and flat, its values with their sources, and is put into the circuit', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page);
  await page.locator('#library-search').fill('74hc595');
  await inList(page, '74hc595').click();
  await expect(model(page)).toHaveAttribute('data-board', '74hc595');
  await expect(page.getByRole('application', { name: /^3D model of the 74HC595/ })).toBeVisible();
  // A chip has no use for the note about programs.
  await expect(page.locator('.board-note')).toBeHidden();
  await expect(rows(page)).toHaveCount(16);
  await expect(rows(page).locator('.board-number')).toHaveText(Array.from({ length: 16 }, (_, i) => String(i + 1)));
  await expect(page.locator('.pin-label')).toHaveCount(16);
  await expect(page.locator('.pin-label:visible')).toHaveCount(16);

  // Row, 3D picture and card show the same pin, from either side.
  const eighth = rows(page).nth(7);
  const id = (await eighth.getAttribute('data-pin'))!;
  await eighth.getByRole('button').click();
  await expect(eighth).toHaveAttribute('aria-selected', 'true');
  await expect(card(page)).toContainText('Pin 8');
  await expect(card(page)).toContainText('Ground');
  await expect(page.locator(`.pin-label[data-label="${id}"]`)).toHaveAttribute('data-marked', 'true');
  const first = await markedAt(page);
  const last = rows(page).last();
  const other = (await last.getAttribute('data-pin'))!;
  await page.locator(`.pin-label[data-label="${other}"]`).click();
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(card(page)).toContainText('Pin 16');
  expect(await markedAt(page)).not.toEqual(first);

  // The same in the flat pinout.
  await page.keyboard.press('d');
  await expect(stage(page)).toHaveAttribute('data-view', 'flat');
  const flat = page.locator('.board-flat');
  await expect(flat.locator('.pinout-pin')).toHaveCount(16);
  await expect(flat.locator(`.pinout-pin[data-pin="${other}"]`)).toHaveAttribute('data-mark', 'true');
  await flat.locator(`.pinout-pin[data-pin="${id}"]`).click();
  await expect(eighth).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('d');
  await expect(stage(page)).toHaveAttribute('data-view', '3d');

  // The names are switched off and on.
  await lab.command('board-names').click();
  await expect(page.locator('.pin-labels')).toBeHidden();
  await lab.command('board-names').click();
  await expect(page.locator('.pin-label:visible')).toHaveCount(16);

  // Its values: the limits apart from the rest, each with its source.
  await tab(page, 'Values').click();
  await expect(details(page).locator('.sheet-limits')).toContainText('Never pass these');
  await expect(details(page).locator('.sheet-limits dd').first()).toHaveText(/\d.*\[\d+\]$/);
  await expect(details(page).getByRole('heading', { name: 'Electrical' })).toBeVisible();
  await tab(page, 'Symbol').click();
  await expect(details(page).locator('.sheet-symbol .symbol')).toBeVisible();
  await tab(page, 'Sources').click();
  await expect(details(page).locator('.board-sources li').first()).toContainText(/https:\/\//);

  await lab.command('board-add').click();
  await expect(page.locator('.message')).toHaveText(/^74HC595.* is in the circuit now, as U1\.$/);
  await tab(page, 'About').click();
  await expect(details(page).getByRole('heading', { name: 'Now, on U1 in the circuit' })).toBeVisible();
  expect(await cutOff(page)).toEqual([]);
  expect(await lowContrast(page)).toEqual([]);
});

test('the list is searched and narrowed, and says when nothing fits', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await openBoards(page, '3d', 'About');
  const all = await page.locator('.item').count();
  expect(all).toBeGreaterThan(20);
  await page.locator('.item-section[data-section=boards]').click();
  await expect(page.locator('.item:visible')).toHaveCount(BOARDS.length);
  await page.locator('#library-search').fill('nano');
  await expect(inList(page, 'nano')).toBeVisible();
  await expect(inList(page, 'uno')).toBeHidden();
  await page.locator('#library-search').fill('nothing like this');
  await expect(page.locator('.library-list')).toContainText('Nothing here has that name.');
  await page.locator('#library-search').fill('');
  await page.locator('.item-section[data-section=all]').click();
  await expect(page.locator('.item:not([hidden])')).toHaveCount(all);
});

test('without 3D the screen still works, with a flat drawing, and says why', async ({ lab, page }) => {
  await lab.counts(0, 0);
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : Reflect.apply(real, this, [kind, ...rest]);
    } as typeof real;
  });
  await lab.open();
  const fetched: string[] = [];
  page.on('request', (r) => fetched.push(r.url()));
  await openBoards(page, 'flat');
  // Three.js is not even fetched.
  expect(fetched.some((url) => /view3d/.test(url))).toBe(false);
  await expect(page.locator('.board-why')).toHaveText('This computer cannot draw 3D: its graphics are switched off or too old. The Library shows everything flat from above instead. The pins, the table and the details work the same.');
  const flat = page.locator('.board-flat');
  await expect(flat).toBeVisible();
  await expect(flat.locator('.flat-pin')).toHaveCount(32);
  await expect(rows(page)).toHaveCount(32);
  // The views need 3D. Everything else is there.
  await expect(lab.command('board-top')).toHaveAttribute('aria-disabled', 'true');
  await expect(lab.command('board-add')).not.toHaveAttribute('aria-disabled', 'true');
  // A pin of the drawing picks the same pin in the table and the details, and the other way round.
  await flat.locator('.flat-pin[data-pin="d13"]').click();
  await expect(row(page, 'd13')).toHaveAttribute('aria-selected', 'true');
  await expect(card(page).locator('h3').first()).toHaveText('13');
  await expect(flat.locator('.flat-mark')).toBeVisible();
  await row(page, 'a0').getByRole('button').click();
  // The ring of the drawing lies on the pin that the table picked.
  const a0 = flat.locator('.flat-pin[data-pin="a0"]');
  await expect(flat.locator('.flat-mark')).toHaveAttribute('cx', (await a0.getAttribute('cx'))!);
  await expect(flat.locator('.flat-mark')).toHaveAttribute('cy', (await a0.getAttribute('cy'))!);
  await page.keyboard.press('n');
  await expect(row(page, 'a1')).toHaveAttribute('aria-selected', 'true');
  expect(await cutOff(page)).toEqual([]);
  expect(await lowContrast(page)).toEqual([]);
  // The other boards too, and the lights of the drawing follow the circuit.
  await inList(page, 'esp32-devkit-v1').click();
  await expect(flat.locator('.flat-pin')).toHaveCount(30);
  await inList(page, 'uno').click();
  await lab.command('board-add').click();
  await tab(page, 'About').click();
  await details(page).locator('[data-command=power]:visible').click();
  await expect(reading(page, 'power')).toHaveText('On');
  // The green ON light of the drawing is lit, the yellow L light is not: no program runs.
  await expect(flat.locator('[data-light="green"]')).toHaveAttribute('data-lit', '');
  await expect(flat.locator('[data-light="yellow"]')).not.toHaveAttribute('data-lit');
});

for (const [width, height] of [
  [1366, 768],
  [1093, 614],
] as const) {
  test(`nothing of the Library is cut off at ${width}×${height}`, async ({ lab, page }) => {
    await page.setViewportSize({ width, height });
    await lab.example('uno-blink');
    await lab.counts(5, 4);
    await openBoards(page);
    expect(await cutOff(page)).toEqual([]);
    // With a pin picked and the power on, which is when the details are longest.
    await row(page, 'd13').getByRole('button').click();
    await details(page).locator('[data-command=power]:visible').click();
    await expect(reading(page, 'volts')).toHaveText(/V$/);
    expect(await cutOff(page)).toEqual([]);
    // The note of a board that is information only, and the longest names.
    await inList(page, INFORMATION.id).click();
    await expect(page.locator('.board-note')).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    await inList(page, 'esp32-devkit-v1').click();
    expect(await cutOff(page)).toEqual([]);
    await filter(page, 'analog').click();
    await rows(page).first().getByRole('button').click();
    expect(await cutOff(page)).toEqual([]);
    // The name of the picked pin on the model is inside the picture.
    const at = await markedAt(page);
    const box = (await model(page).boundingBox())!;
    expect(at.x).toBeGreaterThan(box.x);
    expect(at.x).toBeLessThan(box.x + box.width);
    expect(at.y).toBeGreaterThan(box.y);
    expect(at.y).toBeLessThan(box.y + box.height);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the ${theme} theme has clear text in the Library`, async ({ lab, page }) => {
    if (theme === 'light') await lab.command('theme').click();
    await lab.example('uno-blink');
    await lab.counts(5, 4);
    await openBoards(page);
    expect(await lowContrast(page)).toEqual([]);
    await row(page, 'd13').getByRole('button').click();
    await details(page).locator('[data-command=power]:visible').click();
    await expect(reading(page, 'volts')).toHaveText(/V$/);
    await row(page, 'a0').hover();
    expect(await lowContrast(page)).toEqual([]);
    await inList(page, INFORMATION.id).click();
    await expect(page.locator('.board-note')).toBeVisible();
    expect(await lowContrast(page)).toEqual([]);
    await inList(page, 'esp32-devkit-v1').click();
    await row(page, 'gpio34').getByRole('button').click();
    await expect(details(page).locator('.board-warning')).toBeVisible();
    expect(await lowContrast(page)).toEqual([]);
    await filter(page, 'i2c').click();
    await page.locator('#board-search').fill('nothing like this');
    await expect(page.locator('.board-table')).toContainText('No pin fits.');
    expect(await lowContrast(page)).toEqual([]);
  });
}

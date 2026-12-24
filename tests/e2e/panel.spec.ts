import type { Page } from '@playwright/test';
import { expect, test } from './test';

const panel = (page: Page) => page.getByRole('dialog');
const load = async (page: Page) => {
  await page.goto('/panel.html');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  await page.evaluate(() => { (window as any).pageClicks = 0; });
};
const alt = (page: Page, selector: string) => page.click(selector, { modifiers: ['Alt'] });

test('Alt-click shows the whole chain and the page sees nothing', async ({ page }) => {
  await load(page);
  await alt(page, '#price');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('heading')).toHaveText('“$0.00” because…');
  expect((await panel(page).locator('.row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))).toEqual([
    'written by confirmed showPrice() product.js:9', 'value came from confirmed /api/product/7 price: 0',
    'requested by confirmed loadVariant() product.js:2', 'started when confirmed you clicked “Blue”',
  ]);
  await alt(page, '#link');
  await expect(panel(page).getByRole('heading')).toHaveText('“A link” because…');
  expect(await page.evaluate(() => [(window as any).pageClicks, location.hash])).toEqual([0, '']);
});

test('a plain click is left alone', async ({ page }) => {
  await load(page);
  await page.click('#link');
  expect(await page.evaluate(() => [(window as any).pageClicks, location.hash])).toEqual([1, '#clicked']);
  await expect(panel(page)).toBeHidden();
});

test('a disabled button can be asked about', async ({ page }) => {
  await load(page);
  const box = (await page.locator('#off').boundingBox())!;
  await page.keyboard.down('Alt');
  await page.mouse.click(box.x + 5, box.y + 5);
  await page.keyboard.up('Alt');
  await expect(panel(page).getByRole('heading')).toHaveText('“Sold out” because…');
});

test('Alt outlines what is under the pointer, and letting go removes it', async ({ page }) => {
  await load(page);
  await page.hover('#title');
  await page.keyboard.down('Alt');
  const outline = page.locator('because-panel .outline');
  await expect(outline).toBeVisible();
  await page.hover('#price');
  const [o, t] = [await outline.boundingBox(), await page.locator('#price').boundingBox()];
  expect(Math.abs(o!.y - (t!.y - 4))).toBeLessThan(1);
  await page.keyboard.up('Alt');
  await expect(outline).toBeHidden();
});

test('keyboard: focus moves in, arrows walk rows, Enter shows the JSON, Escape returns focus', async ({ page }) => {
  await load(page);
  await page.focus('#blue');
  await page.evaluate(() => window.__because!.open('#price'));
  const focused = () => page.evaluate(() => (document.querySelector('because-panel')!.shadowRoot!.activeElement as HTMLElement)?.innerText.replace(/\s+/g, ' '));
  expect(await focused()).toContain('written by');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toContain('value came from');
  await page.keyboard.press('Enter');
  const json = panel(page).getByLabel('The response around this field');
  await expect(json).toHaveText('{ id: 7 price: 0 name: "Blue mug" }');
  await expect(json.locator('mark')).toHaveText('price: 0');
  await page.keyboard.press('End');
  expect(await focused()).toContain('started when');
  await page.keyboard.press('ArrowDown');
  expect(await focused()).toContain('started when');
  await page.keyboard.press('Home');
  expect(await focused()).toContain('written by');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('blue');
  expect(await page.evaluate(() => (window as any).lastKey)).toBeUndefined();
});

test('the panel itself is not traced and its clicks stay inside', async ({ page, explain }) => {
  await load(page);
  await alt(page, '#price');
  await panel(page).getByRole('button', { name: /value came from/ }).click();
  await expect(panel(page).locator('pre')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await expect(panel(page)).toBeHidden();
  expect(await page.evaluate(() => (window as any).pageClicks)).toBe(0);
  expect((await explain('#price')).trigger).toEqual({ kind: 'event', type: 'click', label: 'Blue' });
});

test('likely links are stitched and lost links are cut', async ({ page }) => {
  await load(page);
  await alt(page, '#later');
  await expect(panel(page).locator('li.likely')).not.toHaveCount(0);
  await alt(page, '#tie');
  await expect(panel(page).locator('li.lost')).toHaveCount(1);
  await expect(panel(page)).toContainText('nothing tells them apart');
  await expect(panel(page).locator('.options')).toHaveCount(2);
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 700, height: 500 }, { width: 390, height: 844 }])
  test(`stays on screen next to every edge at ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await load(page);
    for (const id of ['#tl', '#tr', '#bl', '#br', '#price']) {
      await page.evaluate((s) => window.__because!.open(s), id);
      const box = (await panel(page).boundingBox())!;
      const el = (await page.locator(id).boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.y, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(box.y + box.height, id).toBeLessThanOrEqual(viewport.height + 0.5);
      const covered = box.x < el.x + el.width && el.x < box.x + box.width && box.y < el.y + el.height && el.y < box.y + box.height;
      if (viewport.width !== 700) expect([id, covered]).toEqual([id, false]);
    }
  });

test('the outline follows the element when the page scrolls', async ({ page }) => {
  await load(page);
  await alt(page, '#price');
  await page.mouse.move(5, 300);
  await page.mouse.wheel(0, 90);
  await expect.poll(async () => Math.round((await page.locator('because-panel .outline').boundingBox())!.y - (await page.locator('#price').boundingBox())!.y)).toBe(-4);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('a long press opens the panel, a tap does not', async ({ page }) => {
    await load(page);
    await page.tap('#title');
    await page.waitForTimeout(700);
    await expect(panel(page)).toBeHidden();
    const box = (await page.locator('#price').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const point = [{ x: box.x + 20, y: box.y + 20 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
    await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(panel(page).getByRole('heading')).toHaveText('“$0.00” because…');
    await page.waitForTimeout(400);
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Close' }).tap();
    await expect(panel(page)).toBeHidden();
  });
});

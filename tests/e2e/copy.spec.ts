import { expect, test } from './test';

const load = async (page: import('@playwright/test').Page) => {
  await page.goto('/panel.html');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  await page.click('#price', { modifiers: ['Alt'] });
};

test('Copy for AI puts the chain on the clipboard', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await load(page);
  await page.getByRole('button', { name: 'Copy for AI' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('`showPrice()`');
  expect(text).toContain('fixtures/product.js:9');
  expect(text).toContain('/api/product/7');
  expect(text).toContain('you clicked “Blue”');
  expect(text).toContain(`${baseURL}/panel.html`);
  expect(text.length).toBeLessThanOrEqual(1500);
});

test('copying works on a page without the clipboard API', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read']);
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined, configurable: true }));
  await load(page);
  const copied = page.evaluate(() => new Promise<string>((done) => document.addEventListener('copy', (e) => {
    const box = e.composedPath()[0] as HTMLTextAreaElement;
    done(box.value ?? '');
  }, { capture: true, once: true })));
  await page.getByRole('button', { name: 'Copy for AI' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await copied).toContain('showPrice()');
});

test('when the browser refuses, the text is shown to be copied by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => ({ writeText: () => Promise.reject(new Error('no')) }), configurable: true });
    document.execCommand = () => false;
  });
  await load(page);
  await page.getByRole('button', { name: 'Copy for AI' }).click();
  const box = page.getByRole('textbox', { name: 'Text for AI' });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(/showPrice\(\)/);
});

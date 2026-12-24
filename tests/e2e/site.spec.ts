import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { extname, join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { devices, expect, test as base, type Page } from '@playwright/test';
import { explainOn, field } from './test';

const site = resolve(import.meta.dirname, '../../dist/site');
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** The site the way GitHub Pages serves it: under a folder, with nothing else reachable. */
const test = base.extend<{ outside: string[] }, { server: string }>({
  server: [async ({}, use) => {
    const server = http.createServer((req, res) => {
      const path = new URL(req.url!, 'http://x').pathname;
      const file = join(site, path.replace(/^\/because\//, '').replace(/^$/, 'index.html'));
      (path.startsWith('/because/') ? readFile(file) : Promise.reject(new Error('outside')))
        .then((body) => { res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); res.end(body); }, () => { res.writeHead(404); res.end(); });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/because/`);
    server.close();
  }, { scope: 'worker' }],
  outside: [async ({ page, server }, use) => {
    const outside: string[] = [];
    page.on('response', (r) => { if (r.status() >= 400) outside.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => outside.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') outside.push(m.text()); });
    await page.route((url) => !url.href.startsWith(server), (route) => { outside.push(route.request().url()); return route.abort(); });
    await page.goto(server);
    await expect(page.locator('#ribbon .left')).toHaveText('12 left');
    await use(outside);
    expect(outside).toEqual([]);
  }, { auto: true }],
});

const ask = (page: Page, selector: string) => page.click(selector, { modifiers: ['Alt'] });
const panel = (page: Page) => page.getByRole('dialog');

test('the four bugs are there and each one leads to its cause', async ({ page }) => {
  await expect(page.locator('#greeting')).toHaveText('Hello, undefined');
  const greeting = await explainOn(page, '#greeting');
  expect(greeting.write!.frame).toMatchObject({ fn: 'greetVisitor' });
  expect(greeting.notes.join()).toContain('first_name');

  await page.getByLabel('Indigo').check();
  await expect(page.locator('#thread-price')).toHaveText('$0.00');
  const price = await explainOn(page, '#thread-price');
  expect(price).toMatchObject({ write: { frame: { fn: 'showThread' } }, source: { confidence: 'confirmed', value: { path: '$.price', raw: 0 } }, trigger: { label: 'Indigo' } });
  expect(price.requests[0]!.url).toContain('data/thread-indigo.json');
  expect(price.requests[0]!.frames.map((f) => f.fn)).toContain('chooseColour');

  const stock = await explainOn(page, '#ribbon .left');
  await expect(page.locator('#ribbon .sold-out')).toBeVisible();
  expect(field(stock)).toEqual(['/because/data/stock-last-night.json', '$.ribbon']);
  expect(stock.write!.frame!.fn).toBe('showStock');

  const picture = await explainOn(page, '#buttons img');
  expect(field(picture)).toEqual(['/because/data/photos.json', '$[1]']);
  expect(picture.write!.frame!.fn).toContain('showPhotos');
});

test('asking ticks a bug off, and Fix it repairs it', async ({ page }) => {
  await page.getByLabel('Indigo').check();
  await expect(page.locator('#thread-price')).toHaveText('$0.00');
  for (const [selector, count] of [['#thread-price', '1 of 4'], ['#greeting', '2 of 4'], ['#ribbon .left', '3 of 4'], ['#buttons img', 'all four']] as const) {
    await ask(page, selector);
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#found')).toContainText(count);
    await page.keyboard.press('Escape');
  }
  for (const name of ['greeting', 'price', 'stock', 'picture']) await page.click(`#bug-${name} button`);
  await expect(page.locator('#thread-price')).toHaveText('$5.25');
  await expect(page.locator('#greeting')).toHaveText('Hello, Amina');
  await expect(page.locator('#ribbon .left')).toHaveText('0 left');
  await expect(page.locator('#buttons img')).toHaveAttribute('src', 'pictures/buttons.svg');
});

test('everything else can be asked about too', async ({ page }) => {
  for (const [selector, kind] of [['h1', 'html'], ['nav a:last-child', 'html'], ['#sure > p', 'html'], ['.sign', 'html'], ['#ribbon h3', 'response'], ['#shears .price', 'response']] as const)
    expect.soft([selector, (await explainOn(page, selector)).source?.value.kind]).toEqual([selector, kind]);
  await page.click('#add');
  expect((await explainOn(page, '#basket')).trigger).toMatchObject({ label: 'Add to basket' });
});

test('every link inside the site leads somewhere', async ({ page, server }) => {
  const links = await page.locator('a[href]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
  for (const link of links.filter((l) => l.startsWith(server))) {
    const [url, hash] = link.split('#');
    expect((await page.request.get(url!)).status(), url).toBe(200);
    if (hash) await expect(page.locator(`#${hash}`)).toHaveCount(1);
  }
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
  test.use(phone);
  test('says to press and hold, fits the width, and a long press works', async ({ page }) => {
    await expect(page.getByText('Press and hold anything on this page')).toBeVisible();
    await expect(page.getByText('Hold Alt')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const box = page.locator('#greeting');
    await box.dispatchEvent('touchstart', { touches: [{ identifier: 0, clientX: 40, clientY: 400 }] }).catch(() => undefined);
    await box.evaluate((el) => {
      const touch = new Touch({ identifier: 1, target: el, clientX: 40, clientY: 400 });
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }));
    });
    await expect(panel(page)).toContainText('greetVisitor()');
    await expect(page.locator('#found')).toHaveText('1 of 4 causes found');
  });
});

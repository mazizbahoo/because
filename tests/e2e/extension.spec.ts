import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { expect, explainOn, field, test as base } from './test';

const root = resolve(import.meta.dirname, '../..');
const built = join(root, 'dist/extension');

type Run = { context: BrowserContext; id: string };
const test = base.extend<{ allowed: Run; asShipped: Run }>({
  // Chrome's own permission question can't be answered by a test. This copy is allowed on the test server from the start.
  allowed: async ({}, use) => {
    await start(async (folder) => {
      const path = join(folder, 'manifest.json');
      const manifest = JSON.parse(await readFile(path, 'utf8'));
      await writeFile(path, JSON.stringify({ ...manifest, host_permissions: ['http://127.0.0.1/*'] }));
    }, use);
  },
  asShipped: async ({}, use) => { await start(async () => {}, use); },
});

async function start(change: (folder: string) => Promise<void>, use: (run: Run) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), 'because-'));
  const folder = join(home, 'extension');
  await cp(built, folder, { recursive: true });
  await change(folder);
  const context = await chromium.launchPersistentContext(join(home, 'profile'), {
    channel: 'chromium', args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await use({ context, id: new URL(worker.url()).host });
  await context.close();
  await rm(home, { recursive: true, force: true });
}

/** The popup in a tab of its own, told that `tab` is the one it was opened on. */
async function popup({ context, id }: Run, url: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript((wanted) => {
    const all = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (async () => (await all({})).filter((t: { url?: string; pendingUrl?: string }) => (t.url || t.pendingUrl || '').startsWith(wanted)).slice(0, 1)) as never;
  }, url);
  await page.goto(`chrome-extension://${id}/popup.html`);
  return page;
}
declare const chrome: any;

test('does nothing until it is turned on', async ({ asShipped, baseURL }) => {
  const page = await asShipped.context.newPage();
  await page.goto(`${baseURL}/without.html`);
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  expect(await page.evaluate(() => '__because' in window)).toBe(false);
  const manifest = JSON.parse(await readFile(join(built, 'manifest.json'), 'utf8'));
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.permissions.sort()).toEqual(['activeTab', 'scripting']);
});

test('on an allowed site it starts before the page and traces to the click', async ({ allowed, baseURL }) => {
  const page = await allowed.context.newPage();
  // Chrome registers the script a moment after the extension has been installed.
  await expect(async () => {
    await page.goto(`${baseURL}/without.html`);
    expect(await page.evaluate(() => '__because' in window)).toBe(true);
  }).toPass();
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  const e = await explainOn(page, '#price');
  expect(e).toMatchObject({ verdict: 'traced', write: { frame: { fn: 'showPrice' } }, trigger: { label: 'Blue' }, notes: [] });
  expect(field(e)).toEqual(['/api/product/7', '$.price']);
  await page.click('#price', { modifiers: ['Alt'] });
  await expect(page.getByRole('dialog')).toContainText('you clicked “Blue”');
});

test('it also works under a strict Content Security Policy', async ({ allowed, baseURL }) => {
  const page = await allowed.context.newPage();
  await expect(async () => {
    await page.goto(`${baseURL}/without.html?csp=1`);
    expect(await page.evaluate(() => '__because' in window)).toBe(true);
  }).toPass();
  await page.click('#title', { modifiers: ['Alt'] });
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the popup turns a site on, starts at once, asks for a reload, and turns it off', async ({ allowed, baseURL }) => {
  const page = await allowed.context.newPage();
  await page.goto(`${baseURL}/without.html`);
  const box = await popup(allowed, baseURL!);
  await expect(box.getByRole('heading')).toHaveText('On for 127.0.0.1');
  // Pretend it was off: the first question about permissions says no.
  await box.addInitScript(() => {
    let granted = false;
    chrome.permissions.contains = async () => granted;
    chrome.permissions.request = async () => { granted = true; return true; };
    chrome.permissions.remove = async () => { granted = false; return true; };
  });
  await page.evaluate(() => window.__because?.uninstall());
  await box.reload();
  await expect(box.getByRole('heading')).toHaveText('Off for 127.0.0.1');
  await box.getByRole('button', { name: 'Turn on' }).click();
  await expect(box.getByRole('heading')).toHaveText('On for 127.0.0.1');
  await expect(box.getByRole('button', { name: 'Reload the page' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => '__because' in window)).toBe(true);
  await box.getByRole('button', { name: 'Turn off' }).click();
  await expect(box.getByRole('heading')).toHaveText('Off for 127.0.0.1');
  await expect.poll(() => page.evaluate(() => '__because' in window)).toBe(false);
});

test('a refused permission leaves it off', async ({ asShipped, baseURL }) => {
  const page = await asShipped.context.newPage();
  await page.goto(`${baseURL}/without.html`);
  const box = await popup(asShipped, 'chrome-extension:');
  await expect(box.getByRole('heading')).toHaveText('Not on this page');
  await expect(box.getByRole('button')).toHaveCount(0);
});

test('the zip holds the extension, ready for the store', async () => {
  const zip = await readFile(join(root, 'dist/because-extension.zip'));
  const files: Record<string, Buffer> = {};
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const [size, name, extra] = [zip.readUInt32LE(at + 18), zip.readUInt16LE(at + 26), zip.readUInt16LE(at + 28)];
    const from = at + 30 + name + extra;
    files[zip.toString('utf8', at + 30, at + 30 + name)] = inflateRawSync(zip.subarray(from, from + size));
    at = from + size;
  }
  expect(Object.keys(files).sort()).toEqual([
    'background.js', 'because.js', 'icons/128.png', 'icons/16.png', 'icons/32.png', 'icons/48.png', 'manifest.json', 'popup.css', 'popup.html', 'popup.js']);
  const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  expect(JSON.parse(files['manifest.json']!.toString())).toMatchObject({ manifest_version: 3, version });
  expect(files['because.js']!.equals(await readFile(join(root, 'dist/because.js')))).toBe(true);
  expect(files['icons/128.png']!.subarray(1, 4).toString()).toBe('PNG');
});

import type { Page } from '@playwright/test';
import { expect, field, test } from './test';

const without = (page: Page) => page.route('**/because.js', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
const run = (page: Page): Promise<Record<string, unknown>> => page.evaluate(() => (window as any).runProbes());

for (const policy of ['', '?csp=1']) {
  test(`the page can't tell the difference${policy ? ' under a strict Content Security Policy' : ''}`, async ({ page, context }) => {
    const plain = await context.newPage();
    await without(plain);
    const errors: string[][] = [[], []];
    for (const [i, p] of [plain, page].entries()) {
      p.on('console', (m) => { if (m.type() === 'error') errors[i]!.push(m.text().replace(/\S+:\d+/g, '')); });
      p.on('pageerror', (e) => errors[i]!.push(e.message));
      await p.goto(`/transparency.html${policy}`);
    }
    expect(await page.evaluate(() => !!window.__because)).toBe(true);
    expect(await plain.evaluate(() => !!window.__because)).toBe(false);
    const expected = await run(plain), actual = await run(page);
    expect(Object.keys(expected).length).toBeGreaterThan(25);
    for (const name of Object.keys(expected)) {
      if (!policy) expect.soft(String(expected[name]), name).not.toContain('probe failed');
      expect.soft(actual[name], name).toEqual(expected[name]);
    }
    // Network errors are reported whenever the network answers, so their place among the others varies.
    expect(errors[1]!.sort()).toEqual(errors[0]!.sort());
  });
}

test('uninstall leaves every prototype exactly as it was', async ({ page }) => {
  await page.route('**/because.js', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
  await page.goto('/vanilla.html');
  await page.unroute('**/because.js');
  await page.evaluate(() => {
    const snapshot = () => {
      const all = new Map<string, PropertyDescriptor>();
      for (const name of Object.getOwnPropertyNames(window)) {
        const own = Object.getOwnPropertyDescriptor(window, name)!;
        all.set(`window.${name}`, own);
        const proto = typeof own.value === 'function' ? own.value.prototype : undefined;
        if (proto) for (const key of Reflect.ownKeys(proto)) all.set(`${name}.${String(key)}`, Object.getOwnPropertyDescriptor(proto, key)!);
      }
      for (const key of Reflect.ownKeys(JSON)) all.set(`JSON.${String(key)}`, Object.getOwnPropertyDescriptor(JSON, key)!);
      return all;
    };
    (window as any).changed = ((before) => () => {
      const now = snapshot(), out: string[] = [];
      for (const [key, d] of now) {
        const b = before.get(key);
        if (!b || !(['value', 'get', 'set', 'writable', 'enumerable', 'configurable'] as const).every((k) => Object.is(b[k], d[k]))) out.push(key);
      }
      for (const key of before.keys()) if (!now.has(key)) out.push(`removed ${key}`);
      return out.filter((k) => k !== 'window.changed');
    })(snapshot());
  });
  await page.addScriptTag({ url: '/because.js' });
  const patched = await page.evaluate(() => (window as any).changed());
  expect(patched.length).toBeGreaterThan(50);
  await page.evaluate(() => window.__because!.uninstall());
  expect(await page.evaluate(() => (window as any).changed())).toEqual([]);
});

test('uninstall keeps a wrapper the page put around fetch later', async ({ page }) => {
  await page.goto('/vanilla.html');
  const result = await page.evaluate(async () => {
    const inner = window.fetch;
    let calls = 0;
    window.fetch = (...a) => { calls++; return inner(...a); };
    window.__because!.uninstall();
    const user = await (await fetch('/api/user')).json();
    return [calls, user.name, '__because' in window];
  });
  expect(result).toEqual([1, 'Ayesha', false]);
});

test('works under a strict Content Security Policy', async ({ page, explain }) => {
  await page.goto('/vanilla.html?csp=1');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  expect(field(await explain('#price'))).toEqual(['/api/product/7', '$.price']);
});

test('a page that reads bodies itself after a clone still gets a trace', async ({ page, explain }) => {
  await page.goto('/vanilla.html');
  await page.evaluate(async () => {
    const r = await fetch('/api/user');
    const copy = r.clone();
    await r.text();
    const user = await copy.json();
    document.querySelector('#title')!.textContent = user.name;
  });
  const e = await explain('#title');
  expect(field(e)).toEqual(['/api/user', '$.name']);
  expect(e.source!.confidence).toBe('confirmed');
});

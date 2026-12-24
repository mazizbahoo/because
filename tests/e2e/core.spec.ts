import { expect, field, test } from './test';

test.describe('a price fetched on click', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/vanilla.html');
    await page.click('#blue');
    await expect(page.locator('#stock')).toHaveText('3 left');
  });

  test('is traced to its line, field, request and click', async ({ explain, baseURL }) => {
    const e = await explain('#price');
    expect(e.text).toBe('$0.00');
    expect(e.verdict).toBe('traced');
    expect(e.write).toMatchObject({ confidence: 'confirmed', frame: { fn: 'showPrice', file: `${baseURL}/fixtures/product.js`, line: 9, library: false } });
    expect(e.source).toMatchObject({ confidence: 'confirmed', value: { kind: 'response', path: '$.price', raw: 0 } });
    expect(field(e)).toEqual(['/api/product/7', '$.price']);
    expect(e.requests[0]).toMatchObject({ method: 'GET', url: `${baseURL}/api/product/7`, status: 200 });
    expect(e.requests[0]!.frames[0]).toMatchObject({ fn: 'loadVariant', line: 2 });
    expect(e.trigger).toEqual({ kind: 'event', type: 'click', label: 'Blue' });
  });

  test('a second request leads back through the first to the click', async ({ explain, baseURL }) => {
    const e = await explain('#stock');
    expect(field(e)).toEqual(['/api/stock/7', '$.left']);
    expect(e.source!.confidence).toBe('confirmed');
    expect(e.requests.map((r) => r.url)).toEqual([`${baseURL}/api/stock/7`, `${baseURL}/api/product/7`]);
    expect(e.requests[0]!.parent).toBe(e.requests[1]!.id);
    expect(e.trigger).toEqual({ kind: 'event', type: 'click', label: 'Blue' });
  });

  test('text from the page’s own HTML says so', async ({ explain }) => {
    const e = await explain('#title');
    expect(e.source).toEqual({ value: { kind: 'html' }, confidence: 'confirmed' });
    expect(e.trigger).toEqual({ kind: 'load' });
  });

  test('explain accepts an element', async ({ page }) => {
    const text = await page.evaluate(async () => (await window.__because!.explain(document.querySelector('#price')!)).text);
    expect(text).toBe('$0.00');
  });

  test('a selector that matches nothing is a clear error', async ({ explain }) => {
    await expect(explain('#nope')).rejects.toThrow('nothing on this page matches "#nope"');
  });
});

test('installing twice keeps the first installation', async ({ page, explain }) => {
  await page.goto('/vanilla.html');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  const same = await page.evaluate(async () => {
    const before = window.__because;
    const s = document.createElement('script');
    s.src = '/because.js';
    const loaded = new Promise((r) => (s.onload = r));
    document.head.append(s);
    await loaded;
    return before === window.__because;
  });
  expect(same).toBe(true);
  expect((await explain('#price')).source!.confidence).toBe('confirmed');
});

test('installed after the page loaded, it says earlier history is missing and works from then on', async ({ page, explain }) => {
  await page.route('**/because.js', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
  await page.goto('/vanilla.html');
  await page.unroute('**/because.js');
  await page.addScriptTag({ url: '/because.js' });
  const before = await explain('#title');
  expect(before.source?.confidence).toBe('likely');
  expect(before.notes.join(' ')).toContain('started after this page loaded');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  const after = await explain('#price');
  expect(field(after)).toEqual(['/api/product/7', '$.price']);
  expect(after.source!.confidence).toBe('confirmed');
});

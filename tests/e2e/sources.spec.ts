import { expect, field, test } from './test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('profile', '{"first":"Noor","visits":4}');
    localStorage.setItem('theme', 'ocean blue');
    sessionStorage.setItem('basket', 'Two teapots waiting');
  });
  await page.goto('/sources.html');
  await expect(page.locator('#missing')).not.toBeEmpty();
});

for (const [name, path, text] of [
  ['xhr', '$.title', 'Brown Betty'], ['xhrjson', '$.maker', 'Made by Stoke Pottery'], ['textparse', '$.title', 'Brown Betty'],
] as const)
  test(`${name}: field, request, line and click are found`, async ({ page, explain, baseURL }) => {
    await page.click(`#${name}`);
    await expect(page.locator(`#${name}-out`)).toHaveText(text);
    const e = await explain(`#${name}-out`);
    expect(field(e)).toEqual(['/api/teapot', path]);
    expect(e.source!.confidence).toBe('confirmed');
    expect(e.requests[0]!.status).toBe(200);
    expect(e.requests[0]!.frames[0]!.file).toBe(`${baseURL}/fixtures/sources.js`);
    expect(e.write!.frame!.file).toBe(`${baseURL}/fixtures/sources.js`);
    expect(e.trigger).toMatchObject({ kind: 'event', type: 'click' });
  });

test('a value from localStorage names the key', async ({ explain }) => {
  const e = await explain('#theme');
  expect(e.source).toEqual({ value: { kind: 'storage', area: 'local', key: 'theme' }, confidence: 'confirmed' });
  expect(e.requests).toEqual([]);
});
test('a value inside JSON in localStorage names the key', async ({ explain }) => {
  expect((await explain('#greeting')).source).toEqual({ value: { kind: 'storage', area: 'local', key: 'profile' }, confidence: 'confirmed' });
});
test('sessionStorage is told apart from localStorage', async ({ explain }) => {
  expect((await explain('#session')).source!.value).toEqual({ kind: 'storage', area: 'session', key: 'basket' });
});

test('text a person typed names the field', async ({ page, explain }) => {
  await page.locator('#who').pressSequentially('Hamza');
  const mirror = await explain('#mirror');
  expect(mirror.source).toEqual({ value: { kind: 'input', label: 'Your name' }, confidence: 'confirmed' });
  expect(mirror.trigger).toEqual({ kind: 'event', type: 'input', label: 'Your name' });
  const box = await explain('#who');
  expect([box.text, box.source]).toEqual(['Hamza', { value: { kind: 'input', label: 'Your name' }, confidence: 'confirmed' }]);
});
test('a field nobody touched keeps the value from the HTML', async ({ explain }) => {
  const e = await explain('#city');
  expect([e.text, e.source!.value]).toEqual(['Lahore', { kind: 'html' }]);
});
test('a password is never read', async ({ page, explain }) => {
  await page.locator('#pw').fill('correct horse battery');
  const e = JSON.stringify(await explain('#pw'));
  expect(e).not.toContain('horse');
  expect(e).not.toContain('hunter2');
  expect(e).toContain('password field');
});

test('text in the original HTML', async ({ explain }) => {
  expect((await explain('#heading')).source).toEqual({ value: { kind: 'html' }, confidence: 'confirmed' });
});
test('server-rendered text is linked to the data sent with the page', async ({ explain }) => {
  const e = await explain('#ssr');
  expect(e.source!.value).toMatchObject({ kind: 'html', path: '$.props.city', from: '#__NEXT_DATA__' });
  expect(e.trigger).toEqual({ kind: 'load' });
});
test('embedded JSON written by a script', async ({ explain }) => {
  const e = await explain('#embedded');
  expect(e.source!.value).toMatchObject({ kind: 'html', path: '$.banner', raw: 'Free delivery on Fridays' });
  expect(e.write!.frame!.line).toBe(35);
});
test('text copied from a template in the HTML', async ({ explain }) => {
  const e = await explain('#rows em');
  expect(e.source!.value).toEqual({ kind: 'html' });
  expect(e.write!.frame!.file).toContain('sources.js');
  expect((await explain('#rows b')).source!.value.kind).toBe('code');
});

test('hard-coded text points at the line', async ({ page, explain }) => {
  await page.click('#hard');
  const e = await explain('#hard-out');
  expect(e.source!.value).toMatchObject({ kind: 'code', frame: { line: 28 } });
  expect(e.trigger).toEqual({ kind: 'event', type: 'click', label: 'Hard-coded' });
  const sum = await explain('#sum-out');
  expect(sum.source).toMatchObject({ value: { kind: 'code' }, confidence: 'likely' });
  expect(sum.notes.join(' ')).toContain('worked it out');
});

test('HTML fetched as text is found by its content', async ({ page, explain }) => {
  await page.click('#partial');
  await expect(page.locator('#ptitle')).toBeVisible();
  const e = await explain('#ptitle');
  expect(field(e)).toEqual(['/fixtures/partial.html', '$']);
  expect(e.source!.value).toMatchObject({ transform: 'part of a text response' });
});

test('an image explains its address', async ({ page, explain, baseURL }) => {
  await page.click('#pic');
  await expect(page.locator('#photo')).toHaveAttribute('src', /red/);
  const e = await explain('#photo');
  expect(e.text).toBe(`${baseURL}/fixtures/red.svg`);
  expect(field(e)).toEqual(['/api/teapot', '$.image']);
  expect(e.source!.confidence).toBe('confirmed');
  expect((await explain('#logo')).source!.value).toEqual({ kind: 'html' });
});

test('a missing field is reported with the fields that do exist', async ({ explain }) => {
  const e = await explain('#missing');
  expect(e.text).toBe('Hello, undefined');
  expect([e.verdict, e.source]).toEqual(['partial', undefined]);
  expect(new URL(e.requests[0]!.url).pathname).toBe('/api/user');
  expect(e.notes.join(' ')).toContain('“undefined”');
  expect(e.notes.join(' ')).toContain('name, cents');
});

test('a 5 MB response does not freeze the page, and a trace says it was cut short', async ({ page, explain }) => {
  const size = (await (await page.request.get('/api/huge')).body()).length;
  expect(size).toBeGreaterThan(5_000_000);
  const extra = await page.evaluate(async () => {
    const text = await (await fetch('/api/huge')).text();
    // The cost Because adds: parsing the same text with and without a body to match it to.
    const time = (work: () => void) => { const t = performance.now(); work(); return performance.now() - t; };
    const watched = time(() => JSON.parse(text));
    const plain = Math.min(time(() => JSON.parse(text)), time(() => JSON.parse(text)));
    return watched - plain;
  });
  expect(extra).toBeLessThan(100);
  await page.click('#huge');
  await expect(page.locator('#huge-late')).toContainText('row number 49999');
  const early = await explain('#huge-out');
  expect(field(early)).toEqual(['/api/huge', '$.label']);
  const late = await explain('#huge-late');
  expect(late.source?.confidence).not.toBe('confirmed');
  expect(late.notes.join(' ')).toContain('too large to read in full');
});

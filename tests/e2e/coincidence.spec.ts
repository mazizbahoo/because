import type { Page } from '@playwright/test';
import { asText } from '../../src/copy';
import { expect, field, test } from './test';

const step = (page: Page, name: string) => page.evaluate((n) => (window as any).steps[n](), name);
test.beforeEach(({ page }) => page.goto('/coincidence.html').then(() => undefined));

test('a text written in the code is not confirmed as data that says the same', async ({ page, explain }) => {
  await step(page, 'literal');
  for (const [id, path] of [['#saved', '$.state'], ['#kept', '$.plan']] as const) {
    const e = await explain(id);
    expect(e.source).toBeUndefined();
    expect(e.alternatives).toMatchObject([{ kind: 'response', path }, { kind: 'code' }]);
  }
});

test('a number inside a sentence that the code contains belongs to the code', async ({ page, explain }) => {
  await step(page, 'worked');
  expect((await explain('#returns')).source).toMatchObject({ confidence: 'confirmed', value: { kind: 'code' } });
});

test('a short number is only confirmed when the page names its field', async ({ page, explain }) => {
  await step(page, 'worked');
  expect((await explain('#packed')).source?.confidence).not.toBe('confirmed');
  expect((await explain('#basket')).source?.confidence).not.toBe('confirmed');
  const e = await explain('#unread');
  expect(field(e)).toEqual(['/api/cart', '$.unread']);
  expect(e.source!.confidence).toBe('confirmed');
});

test('a counter is not explained by a number of the record next to it', async ({ page, explain }) => {
  await step(page, 'counter');
  await page.waitForTimeout(20);
  await page.click('#more');
  await page.click('#more');
  const e = await explain('#more');
  expect(e.text).toBe('Count is 2');
  expect(e.source?.value.kind).not.toBe('response');
  expect(e.trigger).toMatchObject({ kind: 'event', type: 'click' });
});

test('buttons around a number are not pieces of a price', async ({ page, explain }) => {
  for (let i = 0; i < 3; i++) await page.click('#plus');
  const e = await explain('#amount');
  expect(e.text).toBe('3');
  expect(e.trigger).toEqual({ kind: 'event', type: 'click', label: '+' });
});

test('a text made of two fields names both', async ({ page, explain }) => {
  await step(page, 'two');
  const e = await explain('#full');
  expect(field(e)).toEqual(['/api/person', '$.lastName']);
  expect(e.notes.join(' ')).toContain('firstName: "Ada"');
  expect((await explain('#found')).notes.join(' ')).toContain('hits: 31');
});

test('two answers that say the same are never confirmed, and the other one is mentioned', async ({ page, explain }) => {
  await step(page, 'race');
  for (const id of ['#first', '#second']) {
    const e = await explain(id);
    expect(e.source?.confidence).not.toBe('confirmed');
    expect(e.alternatives.length === 2 || e.notes.join(' ').includes('also appears in one other')).toBe(true);
  }
});

test('secrets are hidden in the shown text too', async ({ page, explain }) => {
  await step(page, 'secrets');
  const texts = [];
  for (const id of ['#secret', '#key', '#reset']) {
    const e = await explain(id);
    texts.push(JSON.stringify(e), asText(e));
  }
  expect(texts.join('\n')).not.toMatch(/hunter22|abc123456789|abcdef123/);
  expect(texts.join('\n')).toContain('step=2');
});

test('a minus sign that was added or left out is recognised', async ({ page, explain }) => {
  await step(page, 'negative');
  expect(field(await explain('#refund'))).toEqual(['/api/ledger', '$.refund']);
  expect(field(await explain('#growth'))).toEqual(['/api/ledger', '$.growth']);
});

test('starting late is mentioned when something could not be traced', async ({ page, explain }) => {
  await page.goto('/without.html');
  await page.evaluate(() => { (window as any).early = fetch('/api/teapot').then((r) => r.json()); });
  await page.evaluate(() => (window as any).early);
  await page.addScriptTag({ url: '/because.js' });
  await page.evaluate(async () => { document.querySelector('#title')!.textContent = (await (window as any).early).title; });
  expect((await explain('#title')).notes.join(' ')).toContain('Load it first');
});

for (const [name, ids] of [['stream', ['#stream']], ['piped', ['#piped']], ['buffer', ['#buffer', '#bytes', '#blob']]] as const)
  test(`a body read as a ${name} is recorded`, async ({ page, explain }) => {
    await step(page, name);
    for (const id of ids) {
      await expect(page.locator(id)).toHaveText('Read in pieces');
      const e = await explain(id);
      expect(field(e)).toEqual(['/api/streamed', '$.words']);
      expect(e.source!.confidence, id).toBe('confirmed');
    }
  });

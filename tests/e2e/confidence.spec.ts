import type { Page } from '@playwright/test';
import { expect, field, test } from './test';

const step = (page: Page, name: string) => page.evaluate((n) => (window as any).steps[n](), name);
test.beforeEach(({ page }) => page.goto('/confidence.html').then(() => undefined));

test('rule 1: written while its response was current is confirmed', async ({ page, explain }) => {
  await page.click('#cred');
  await expect(page.locator('#variant')).toHaveText('£21.25');
  const e = await explain('#variant');
  expect(field(e)).toEqual(['/api/variant', '$.price']);
  expect(e.source!.confidence).toBe('confirmed');
});

test('rule 2: written later, one field matches, so it is only likely', async ({ page, explain }) => {
  await step(page, 'later');
  const e = await explain('#headline');
  expect(field(e)).toEqual(['/api/banner', '$.headline']);
  expect(e.source!.confidence).toBe('likely');
  const d = await explain('#dollars');
  expect(field(d)).toEqual(['/api/banner', '$.cents']);
  expect(d.source).toMatchObject({ confidence: 'likely', value: { transform: 'cents ÷ 100' } });
});

test('rule 3: two products with the same price are told apart by the rest of their row', async ({ page, explain }) => {
  await page.click('#load');
  await expect(page.locator('#mugs li')).toHaveCount(3);
  for (const [i, price] of [[1, 1250], [2, 1250], [3, 1875]] as const) {
    const e = await explain(`#mugs li:nth-child(${i}) span`);
    expect(e.source!.value).toMatchObject({ path: `$.items[${i - 1}].price`, raw: price });
    expect(e.source!.confidence).toBe('confirmed');
  }
  expect((await explain('#mugs li:nth-child(2) i')).source!.value).toMatchObject({ path: '$.items[1].stock', raw: 0 });
});

test('rule 3: the most recent of two equal answers is preferred, and never as confirmed', async ({ page, explain }) => {
  await step(page, 'later');
  await step(page, 'promo');
  const e = await explain('#later');
  expect(field(e)).toEqual(['/api/promo', '$.headline']);
  expect(e.source!.confidence).toBe('likely');
  expect(e.notes.join(' ')).toContain('also appears in one other recorded field');
});

test('rule 3: a tie is listed and nothing is chosen', async ({ page, explain }) => {
  await step(page, 'twins');
  const e = await explain('#twins');
  expect(e.source).toBeUndefined();
  expect(e.alternatives).toMatchObject([{ path: '$.first' }, { path: '$.second' }]);
  expect(e.verdict).toBe('partial');
  expect(new URL(e.requests[0]!.url).pathname).toBe('/api/twins');
});

test('rule 4: a 0 with nothing linking it to data stays unexplained', async ({ page, explain }) => {
  await step(page, 'counters');
  await page.waitForTimeout(20);
  await step(page, 'zero');
  const e = await explain('#zero');
  expect([e.source, e.alternatives]).toEqual([undefined, []]);
  expect(e.verdict).toBe('partial');
  expect(e.notes.join(' ')).toContain('too common a value');
});

test('rule 4: a 0 written while its response was current is a tie when two fields hold 0', async ({ page, explain }) => {
  await step(page, 'counters');
  const e = await explain('#alerts');
  expect(e.source).toBeUndefined();
  expect(e.alternatives).toMatchObject([{ path: '$.alerts' }, { path: '$.drafts' }]);
});

test('rule 5: a 0 in the original HTML is html, whatever the responses hold', async ({ page, explain }) => {
  await step(page, 'counters');
  expect((await explain('#static')).source).toEqual({ value: { kind: 'html' }, confidence: 'confirmed' });
});

test('overlapping requests: the slower one wrote the value and is named', async ({ page, explain }) => {
  await page.click('#cblue');
  await page.click('#cred');
  await expect(page.locator('#variant')).toHaveText('£21.25');
  await expect(page.locator('#variant')).toHaveText('£18.50');
  const e = await explain('#variant');
  expect(e.requests[0]!.url).toContain('colour=blue');
  expect(e.source!.confidence).toBe('confirmed');
  expect(e.trigger).toEqual({ kind: 'event', type: 'click', label: 'Pick blue' });
});

for (const [name, id] of [['collected', '#visits'], ['together', '#visits2']] as const)
  test(`a value written while another response with the same value was current is never confirmed (${name})`, async ({ page, explain }) => {
    await step(page, name);
    expect((await explain(id)).source?.confidence).not.toBe('confirmed');
  });

test('a count of items is named as a count and stays apart from the other number', async ({ page, explain }) => {
  await page.click('#load');
  await expect(page.locator('#count')).toHaveText('3 of 4');
  const e = await explain('#count');
  expect(e.source?.confidence).not.toBe('confirmed');
});

test('a price split over several elements is matched as one number', async ({ page, explain }) => {
  await step(page, 'split');
  for (const id of ['#whole', '#pence', '#split']) {
    const e = await explain(id);
    expect([id, e.text, field(e)]).toEqual([id, '£18.50', ['/api/variant', '$.price']]);
    expect(e.source!.confidence).toBe('confirmed');
  }
  expect((await explain('#whole')).notes.join(' ')).toContain('“18” is one piece of “£18.50”');
  const plain = await explain('#split2');
  expect([plain.text, plain.source!.confidence]).toEqual(['£21.25', 'confirmed']);
});

test('a whole list points at the list, as likely', async ({ page, explain }) => {
  await page.click('#load');
  await expect(page.locator('#mugs li')).toHaveCount(3);
  const list = await explain('#mugs');
  expect(field(list)).toEqual(['/api/mugs', '$.items']);
  expect(list.source!.confidence).toBe('likely');
  expect(field(await explain('#mugs li:nth-child(3)'))).toEqual(['/api/mugs', '$.items[2]']);
});

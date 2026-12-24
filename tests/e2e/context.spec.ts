import { expect, field, test } from './test';

test.beforeEach(({ page }) => page.goto('/context.html').then(() => undefined));
const click = { kind: 'event', type: 'click', label: 'Go' };

test('an event fired by a handler belongs to what started the handler', async ({ page, explain }) => {
  await page.click('#go');
  await expect(page.locator('#d')).not.toBeEmpty();
  expect((await explain('#a')).trigger).toEqual(click);
  expect((await explain('#b')).trigger).toEqual(click);
  expect((await explain('#c')).trigger).toEqual(click);
});
test('a write in an unrelated later task does not claim the click', async ({ page, explain }) => {
  await page.click('#go');
  await expect(page.locator('#d')).not.toBeEmpty();
  expect((await explain('#d')).trigger).toEqual({ kind: 'unknown' });
});
test('hovering is named without quoting a whole paragraph', async ({ page, explain }) => {
  await page.hover('#hover');
  expect((await explain('#e')).trigger).toEqual({ kind: 'event', type: 'mouseover', label: 'div#hover' });
});
test('a click inside a shadow root is named by the button that was clicked', async ({ page }) => {
  await page.click('#host >> button');
  const e = await page.evaluate(() => window.__because!.explain(document.querySelector('#host')!.shadowRoot!.querySelector('p')!));
  expect([e.text, e.trigger]).toEqual(['from the shadow', { kind: 'event', type: 'click', label: 'Inside' }]);
});
test('a debounced request still leads back to the typing', async ({ page, explain }) => {
  await page.evaluate(() => (window as any).steps.debounce());
  await page.locator('#field').pressSequentially('ab');
  await expect(page.locator('#a')).toHaveText('Ayesha');
  const e = await explain('#a');
  expect(field(e)).toEqual(['/api/user', '$.name']);
  expect(e.trigger).toEqual({ kind: 'event', type: 'input', label: 'Field' });
});
test('polling is named as a timer', async ({ page, explain }) => {
  await page.evaluate(() => (window as any).steps.poll());
  await expect(page.locator('#a')).toHaveText('poll second');
  const e = await explain('#a');
  expect(e.trigger).toEqual({ kind: 'timer', label: 'every 60 ms' });
});
test('a request opened by a click is not credited to a timer that runs before it is sent', async ({ page, explain }) => {
  await page.evaluate(() => { (window as any).steps.poller(); (window as any).steps.openThenTimer(); });
  await page.click('#go');
  await expect(page.locator('#a')).toHaveText('Ayesha');
  const e = await explain('#a');
  expect(field(e)).toEqual(['/api/user', '$.name']);
  expect(e.trigger).toEqual(click);
});

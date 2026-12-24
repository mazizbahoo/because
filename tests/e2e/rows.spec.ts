import { expect, field, test } from './test';

test.beforeEach(async ({ page }) => {
  await page.goto('/rows.html');
  await expect(page.locator('#hello')).toHaveText('Hello, Ayesha');
});

test('a one-digit number is found through the rest of its row, even with no spaces between the elements', async ({ explain }) => {
  for (const [i, low] of [[1, 9], [2, 7], [3, 7]]) {
    const e = await explain(`#days li:nth-child(${i}) u`);
    expect(field(e)).toEqual(['/api/week', `$.days[${i! - 1}].low`]);
    expect(e.source).toMatchObject({ confidence: 'likely', value: { raw: low } });
  }
});

test('a one-digit number next to other data is not claimed for a record further away', async ({ explain }) => {
  const e = await explain('#open');
  expect([e.text, e.source]).toEqual(['2 warm days', undefined]);
});

test('a number beside a whole list is not claimed for one row of it', async ({ explain }) => {
  const e = await explain('#highest');
  expect([e.text, e.source, e.alternatives.length]).toEqual(['Up to 23°', undefined, 2]);
});

test('a space that is its own piece of text is kept', async ({ explain }) => {
  expect((await explain('#spaced')).text).toBe('3 items');
});

test('text a person changed comes from the field, not from the data that filled it', async ({ page, explain }) => {
  await page.locator('#name').press('End');
  await page.locator('#name').pressSequentially(' K.');
  await expect(page.locator('#hello')).toHaveText('Hello, Ayesha K.');
  expect((await explain('#hello')).source!.value).toEqual({ kind: 'input', label: 'Display name' });
  // Leaving the field tells the page about the same text again.
  await page.locator('#name').blur();
  expect((await explain('#hello')).source!.value).toEqual({ kind: 'input', label: 'Display name' });
});

test('a storage value read again later still explains what was written before', async ({ page, explain }) => {
  await page.evaluate(() => {
    localStorage.setItem('motto', 'Slow and steady');
    document.querySelector('#hello')!.textContent = localStorage.getItem('motto');
    for (let i = 0; i < 300; i++) localStorage.getItem('motto');
  });
  expect((await explain('#hello')).source!.value).toEqual({ kind: 'storage', area: 'local', key: 'motto' });
});

test('a rounded number is not taken for a common one', async ({ page, explain }) => {
  await page.evaluate(async () => {
    await (await fetch('/api/plan')).json();
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    document.querySelector('#shelf')!.textContent = 'Studio';
    document.querySelector('#open')!.textContent = '1';
  });
  expect((await explain('#open')).source).toBeUndefined();
});

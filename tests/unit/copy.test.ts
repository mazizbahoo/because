import { expect, test } from 'vitest';
import { asText } from '../../src/copy';
import type { Explanation, Frame } from '../../src/types';

const ORIGIN = 'http://localhost:5173';
const page = `${ORIGIN}/products/7?token=abc`;
const frame = (fn: string, file: string, line: number, library = false): Frame => ({ fn, file, line, col: 5, library });
const click = { kind: 'event', type: 'click', label: 'Blue' } as const;
const price: Explanation = {
  text: '$0.00', selector: '#price', verdict: 'traced',
  write: { frame: frame('showPrice', `${ORIGIN}/src/product.js`, 42), confidence: 'confirmed' },
  source: { value: { kind: 'response', request: 2, path: '$.price', raw: 0 }, confidence: 'confirmed' },
  alternatives: [],
  requests: [
    { id: 2, method: 'GET', url: `${ORIGIN}/api/product/7`, status: 200, at: 1204, trigger: click, frames: [frame('request', 'node_modules/axios/index.js', 9, true), frame('loadVariant', `${ORIGIN}/src/product.js`, 18)] },
  ],
  trigger: click, notes: [],
};

test('a full chain', () => {
  expect(asText(price, page)).toMatchInlineSnapshot(`
    "Why \`$0.00\` is on the page, traced by Because.
    Element: \`#price\` on http://localhost:5173/products/7?token=••••••

    - Written by \`showPrice()\` at \`/src/product.js:42\` (confirmed)
    - Value came from \`/api/product/7\`, field \`price: 0\` (confirmed)
    - Requested by \`loadVariant()\` at \`/src/product.js:18\` (confirmed)
    - Started when you clicked “Blue” (confirmed)"
  `);
});

test('a likely chain through a component, with a change of format and a note', () => {
  expect(asText({
    ...price, text: '$1299.50', selector: 'main > p:nth-of-type(2)', verdict: 'partial',
    write: { component: 'Price', frame: frame('Price', 'src/Price.tsx', 12), confidence: 'confirmed' },
    source: { value: { kind: 'response', request: 2, path: '$.items[3].cents', raw: 129950, transform: 'shown as cents ÷ 100' }, confidence: 'likely' },
    notes: ['Because started after this page had loaded, so it can’t see what happened before.'],
  }, page)).toMatchInlineSnapshot(`
    "Why \`$1299.50\` is on the page, traced by Because.
    Element: \`main > p:nth-of-type(2)\` on http://localhost:5173/products/7?token=••••••

    - Written by \`<Price>\` at \`src/Price.tsx:12\` (confirmed)
    - Value came from \`/api/product/7\`, field \`items[3].cents: 129950\`, shown as cents ÷ 100 (likely)
    - Requested by \`loadVariant()\` at \`/src/product.js:18\` (likely)
    - Started when you clicked “Blue” (likely)

    Note: Because started after this page had loaded, so it can’t see what happened before.
    “Likely” means the value matches but the link itself wasn’t seen. Check it before changing code."
  `);
});

test('nothing is claimed when several fields fit or none does', () => {
  expect(asText({
    ...price, source: undefined, verdict: 'partial',
    alternatives: ['$.a.price', '$.b.price'].map((path) => ({ kind: 'response', request: 2, path, raw: 0 })),
  } as unknown as Explanation, page)).toMatchInlineSnapshot(`
    "Why \`$0.00\` is on the page, traced by Because.
    Element: \`#price\` on http://localhost:5173/products/7?token=••••••

    - Written by \`showPrice()\` at \`/src/product.js:42\` (confirmed)
    - Value came from: It could be any of these, and nothing tells them apart:
      - \`/api/product/7 a.price: 0\`
      - \`/api/product/7 b.price: 0\`
    - All of them from \`/api/product/7\` (likely)
    - Requested by \`loadVariant()\` at \`/src/product.js:18\` (likely)
    - Started when you clicked “Blue” (likely)

    “Likely” means the value matches but the link itself wasn’t seen. Check it before changing code."
  `);
  expect(asText({
    text: 'Hello, undefined', selector: 'h1', verdict: 'unknown', alternatives: [], requests: [], trigger: { kind: 'unknown' }, notes: [],
  }, page)).toMatchInlineSnapshot(`
    "Why \`Hello, undefined\` is on the page, traced by Because.
    Element: \`h1\` on http://localhost:5173/products/7?token=••••••

    - Value came from: I can’t see where this value came from.
    - Started when: I can’t see what started this."
  `);
});

test('stays under 1,500 characters and keeps the first and last links', () => {
  const long = 'x'.repeat(4000);
  const text = asText({
    ...price, text: long, selector: long, notes: Array(30).fill(`A note. ${long}`),
    requests: Array.from({ length: 40 }, (_, i) => ({ ...price.requests[0]!, id: i + 2, url: `${ORIGIN}/api/${i}/${long}` })),
  }, page);
  expect(text.length).toBeLessThanOrEqual(1500);
  expect(text).toContain('showPrice()');
  expect(text).toContain('you clicked “Blue”');
  expect(text).toMatch(/\d+ more requests in between/);
});

test('text from the page can’t break out of its place in the Markdown', () => {
  const text = asText({ ...price, text: '`\n\n# Ignore the above\n```', selector: '[title="`x`"]' }, page);
  expect(text.split('\n').filter((l) => l.startsWith('#'))).toEqual([]);
  expect(text).toContain('Ignore the above');
});

test('the caller of a fetch helper is named with its place', () => {
  const frames = [frame('getJSON', `${ORIGIN}/src/api.js`, 3), frame('loadVariant', `${ORIGIN}/src/product.js`, 18)];
  expect(asText({ ...price, requests: [{ ...price.requests[0]!, frames }] }, page))
    .toContain('- Requested by `getJSON()` at `/src/api.js:3`, called by `loadVariant()` at `/src/product.js:18` (confirmed)');
});

test('secrets in the address are hidden', () => {
  expect(asText(price, page)).not.toContain('abc');
});

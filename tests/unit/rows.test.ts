import { describe, expect, test } from 'vitest';
import { rowsOf } from '../../src/rows';
import type { Explanation, Frame } from '../../src/types';

const frame = (fn: string, file: string, line: number, library = false): Frame => ({ fn, file, line, col: 1, library });
const price: Explanation = {
  text: '$0.00', selector: '#price', verdict: 'traced', alternatives: [], notes: [],
  write: { frame: frame('showPrice', 'http://x.test/js/product.js', 42), confidence: 'confirmed' },
  source: { value: { kind: 'response', request: 1, path: '$.price', raw: 0 }, confidence: 'confirmed' },
  requests: [{ id: 1, method: 'GET', url: 'http://x.test/api/product/7', status: 200, at: 5, trigger: { kind: 'event', type: 'click', label: 'Blue' }, frames: [frame('send', 'node_modules/axios/x.js', 1, true), frame('loadVariant', 'http://x.test/js/product.js', 18)] }],
  trigger: { kind: 'event', type: 'click', label: 'Blue' },
};
const lines = (e: Explanation) => rowsOf(e, 'http://x.test').map((r) => [r.label, r.main, r.detail, r.confidence]);

describe('rowsOf', () => {
  test('the chain from the spec', () => {
    expect(lines(price)).toEqual([
      ['written by', 'showPrice()', 'product.js:42', 'confirmed'],
      ['value came from', '/api/product/7', 'price: 0', 'confirmed'],
      ['requested by', 'loadVariant()', 'product.js:18', 'confirmed'],
      ['started when', 'you clicked “Blue”', '', 'confirmed'],
    ]);
  });
  test('everything found through a likely link is likely too', () => {
    const e = { ...price, source: { ...price.source!, confidence: 'likely' as const } };
    expect(lines(e).map((l) => l[3])).toEqual(['confirmed', 'likely', 'likely', 'likely']);
  });
  test('a write or a request that only a library made names the file of the library', () => {
    const lib = frame('_setText', 'http://x.test/vendor/alpine.min.js', 5, true);
    const e: Explanation = { ...price, write: { frame: lib, confidence: 'confirmed' }, requests: [{ ...price.requests[0]!, frames: [lib] }] };
    expect(lines(e)[0]).toEqual(['written by', 'a library', 'alpine.min.js:5', 'confirmed']);
    expect(lines(e)[2]).toEqual(['requested by', 'a library', 'alpine.min.js:5', 'confirmed']);
  });
  test('a chain of requests', () => {
    const second = { ...price.requests[0]!, id: 2, parent: 1, url: 'http://x.test/api/stock/7?size=l' };
    const e: Explanation = { ...price, requests: [second, price.requests[0]!], source: { value: { kind: 'response', request: 2, path: '$.items[1].left', raw: 'three', transform: 'letter case changed' }, confidence: 'confirmed' } };
    expect(lines(e).slice(1)).toEqual([
      ['value came from', '/api/stock/7?size=l', 'items[1].left: "three", letter case changed', 'confirmed'],
      ['requested by', 'loadVariant()', 'product.js:18', 'confirmed'],
      ['after the answer from', '/api/product/7', '', 'confirmed'],
      ['requested by', 'loadVariant()', 'product.js:18', 'confirmed'],
      ['started when', 'you clicked “Blue”', '', 'confirmed'],
    ]);
  });
  test('a request made through a helper names who called the helper', () => {
    const r = price.requests[0]!;
    const helped = (...frames: Frame[]) => lines({ ...price, requests: [{ ...r, frames }] })[2]!.slice(1, 3);
    const helper = frame('getJSON', 'http://x.test/js/api.js', 3), caller = frame('loadVariant', 'http://x.test/js/product.js', 18);
    expect(helped(helper, frame('dispatch', 'node_modules/x/x.js', 1, true), caller)).toEqual(['getJSON()', 'api.js:3, called by loadVariant() at product.js:18']);
    expect(helped(helper, frame('(anonymous)', 'http://x.test/js/product.js', 30))).toEqual(['getJSON()', 'api.js:3']);
    expect(helped(caller, frame('loadVariant', 'http://x.test/js/product.js', 40))).toEqual(['loadVariant()', 'product.js:18']);
  });
  test('a missing source is said, not hidden', () => {
    const e: Explanation = { ...price, source: undefined, verdict: 'partial' };
    expect(lines(e)[1]).toEqual(['value came from', 'I can’t see where this value came from.', '', undefined]);
    expect(lines(e)[2]).toEqual(['written while handling', '/api/product/7', '', 'confirmed']);
  });
  test('a tie lists the candidates', () => {
    const e: Explanation = { ...price, source: undefined, alternatives: [{ kind: 'response', request: 1, path: '$.a', raw: 1 }, { kind: 'response', request: 1, path: '$.b', raw: 1 }] };
    const row = rowsOf(e, 'http://x.test')[1]!;
    expect([row.main, row.options]).toEqual(['It could be any of these, and nothing tells them apart:', ['/api/product/7  a: 1', '/api/product/7  b: 1']]);
  });
  test('component, other origins, storage, input, code, html, timers and unknown triggers', () => {
    const of = (value: NonNullable<Explanation['source']>['value'], more: Partial<Explanation> = {}) =>
      lines({ ...price, requests: [], source: { value, confidence: 'confirmed' }, ...more });
    expect(of({ kind: 'storage', area: 'local', key: 'theme' })[1]!.slice(1, 3)).toEqual(['localStorage', 'key “theme”']);
    expect(of({ kind: 'input', label: 'Your name' })[1]!.slice(1, 3)).toEqual(['what you typed', 'in “Your name”']);
    expect(of({ kind: 'html' })[1]!.slice(1, 3)).toEqual(['this page’s HTML', '']);
    expect(of({ kind: 'html', path: '$.city', raw: 'Karachi', from: '#__NEXT_DATA__' })[1]!.slice(1, 3)).toEqual(['data sent inside this page’s HTML', 'city: "Karachi", in #__NEXT_DATA__']);
    expect(of({ kind: 'code', frame: frame('greet', 'src/App.jsx', 3) })[1]!.slice(1, 3)).toEqual(['the code itself', 'App.jsx:3']);
    const last = (trigger: Explanation['trigger']) => of({ kind: 'html' }, { trigger }).at(-1)!.slice(0, 2);
    expect(last({ kind: 'load' })).toEqual(['started when', 'the page loaded']);
    expect(last({ kind: 'timer', label: 'every 5 s' })).toEqual(['started when', 'a timer fired every 5 s']);
    expect(last({ kind: 'event', type: 'input', label: 'Search' })).toEqual(['started when', 'you typed in “Search”']);
    expect(last({ kind: 'unknown' })).toEqual(['started when', 'I can’t see what started this.']);
    expect(lines({ ...price, write: { component: 'PriceTag', confidence: 'confirmed' } })[0]!.slice(1, 3)).toEqual(['<PriceTag>', '']);
    expect(lines({ ...price, requests: [{ ...price.requests[0]!, url: 'https://api.other.test/v1/p', method: 'POST' }] })[1]![1]).toBe('POST api.other.test/v1/p');
  });
  test('data requested by something else than the write', () => {
    const e: Explanation = { ...price, requests: [{ ...price.requests[0]!, trigger: { kind: 'load' } }] };
    expect(lines(e).at(-1)).toEqual(['started when', 'you clicked “Blue”', 'The data was requested earlier, when the page loaded.', 'confirmed']);
  });
});

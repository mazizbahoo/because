import { describe, expect, test } from 'vitest';
import { isLibrary, parseStack, resolveStack } from '../../src/frames';

describe('parseStack', () => {
  test('reads V8 frames', () => {
    const stack = `Error: x
    at showPrice (http://localhost/product.js:42:7)
    at async loadVariant (http://localhost/product.js:18:3)
    at HTMLButtonElement.onclick (http://localhost/:9:21)
    at HTMLButtonElement.loadVariant (http://localhost/product.js:18:3)
    at new Cart (http://localhost/cart.js:3:1)
    at Object.render [as draw] (http://localhost/a(b).js:4:2)
    at http://localhost/product.js:50:11
    at Array.forEach (<anonymous>)
    at async Promise.all (index 0)`;
    expect(parseStack(stack).map((f) => [f.fn, f.file, f.line, f.col])).toEqual([
      ['showPrice', 'http://localhost/product.js', 42, 7],
      ['loadVariant', 'http://localhost/product.js', 18, 3],
      ['HTMLButtonElement.onclick', 'http://localhost/', 9, 21],
      ['loadVariant', 'http://localhost/product.js', 18, 3],
      ['new Cart', 'http://localhost/cart.js', 3, 1],
      ['draw', 'http://localhost/a(b).js', 4, 2],
      ['(anonymous)', 'http://localhost/product.js', 50, 11],
    ]);
  });
  test('reads eval frames by their outer position', () => {
    const [f] = parseStack(`Error\n    at run (eval at boot (http://localhost/x.js:5:6), <anonymous>:1:1)`);
    expect([f!.fn, f!.file, f!.line]).toEqual(['run', 'http://localhost/x.js', 5]);
  });
  test('rubbish gives no frames', () => {
    expect(parseStack('')).toEqual([]);
    expect(parseStack(undefined as unknown as string)).toEqual([]);
  });
});

test('places inside a React server component are left out and mentioned', async () => {
  const { frames, notes } = await resolveStack({ stack: 'Error\n    at Page (about://React/Prerender/file:///app/.next/dev/server/chunks/ssr/page.js?3:42:7)' });
  expect(frames).toEqual([]);
  expect(notes.join()).toContain('server component');
});

describe('isLibrary', () => {
  test.each([
    'http://localhost/node_modules/react-dom/client.js',
    'http://localhost/node_modules/.vite/deps/vue.js?v=1',
    '../../node_modules/axios/lib/core.js',
    'https://unpkg.com/jquery@3/dist/jquery.min.js',
    'http://localhost/js/jquery-4.1.0.min.js',
    'http://localhost/vendor/react-dom.production.min.js',
    'chrome-extension://abc/x.js',
  ])('%s', (f) => expect(isLibrary(f)).toBe(true));
  test.each(['http://localhost/product.js', 'src/App.jsx', 'src/react-widgets/Card.jsx'])('%s is the page’s own', (f) =>
    expect(isLibrary(f)).toBe(false));
});

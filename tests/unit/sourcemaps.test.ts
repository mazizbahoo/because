import { describe, expect, test } from 'vitest';
import { cleanSource, enclosingFunction } from '../../src/sourcemaps';

const at = (code: string): string | undefined => {
  const i = code.indexOf('▲');
  const before = code.slice(0, i).split('\n');
  return enclosingFunction(code.replace('▲', ''), before.length, before[before.length - 1]!.length);
};

describe('enclosingFunction', () => {
  test('declaration', () => expect(at('async function loadMugs() {\n  const r = await ▲fetch("/x");\n}')).toBe('loadMugs'));
  test('arrow without a body', () => expect(at('const money = (c) => ▲format(c);')).toBe('money'));
  test('arrow with a body', () => expect(at('export const pick = async (id) => {\n  if (id) {\n    ▲go();\n  }\n};')).toBe('pick'));
  test('method', () => expect(at('class A {\n  render(x, { y }) {\n    for (const a of x) { ▲b(a); }\n  }\n}')).toBe('render'));
  test('object method and property', () => {
    expect(at('const o = { draw() { ▲x(); } };')).toBe('draw');
    expect(at('const o = { paint: function () { ▲x(); } };')).toBe('paint');
  });
  test('a sibling that already closed is not the one', () => expect(at('function a() { one(); }\nfunction b() {\n  ▲two();\n}')).toBe('b'));
  test('an unnamed callback goes by the function around it', () => expect(at('function boot() {\n  on("click", () => {\n    ▲x();\n  });\n}')).toBe('boot'));
  test('top level code has no name', () => expect(at('const a = 1;\n▲x();')).toBeUndefined());
  test('braces in strings do not confuse it', () => expect(at('function f() {\n  log("}");\n  ▲x();\n}')).toBe('f'));
});

describe('cleanSource', () => {
  test.each([
    ['http://localhost:5173/src/App.jsx', 'src/App.jsx'],
    ['webpack://my-app/./src/App.jsx', 'src/App.jsx'],
    ['webpack:///src/App.jsx?a1b2', 'src/App.jsx'],
    ['../../../src/App.jsx', 'src/App.jsx'],
  ])('%s', (from, to) => expect(cleanSource(from)).toBe(to));
});

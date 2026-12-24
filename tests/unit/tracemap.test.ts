import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { transform } from 'esbuild';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { positionIn, readMap } from '../../src/tracemap';

const file = new URL('../../src/explain.ts', import.meta.url);
const MAP_URL = 'http://x.test/assets/app.js.map';

describe('readMap', () => {
  test('agrees with @jridgewell/trace-mapping at every tenth column of a real minified file', async () => {
    const { code, map } = await transform(readFileSync(file, 'utf8'), { loader: 'ts', minify: true, sourcemap: 'external', sourcefile: '../src/explain.ts' });
    const reference = new TraceMap(map, MAP_URL), ours = readMap(JSON.parse(map), MAP_URL);
    let compared = 0;
    for (const [i, line] of code.split('\n').entries())
      for (let column = 0; column < line.length; column += 10) {
        const r = originalPositionFor(reference, { line: i + 1, column }), o = positionIn(ours, i + 1, column);
        expect([o?.source, o?.line, o?.column]).toEqual(r.source === null ? [undefined, undefined, undefined] : [r.source, r.line, r.column]);
        compared++;
      }
    expect(compared).toBeGreaterThan(500);
  });
  test('sections, as Turbopack writes them', () => {
    const part = (source: string) => ({ version: 3 as const, sources: [source], sourcesContent: [`// ${source}`], mappings: 'AAAA;AACA', names: [] });
    const map = readMap({ version: 3, sections: [{ offset: { line: 0, column: 0 }, map: part('/a.ts') }, { offset: { line: 5, column: 4 }, map: part('/b.ts') }] }, MAP_URL);
    expect(positionIn(map, 2, 3)).toMatchObject({ source: 'http://x.test/a.ts', line: 2, column: 0, content: '// /a.ts' });
    expect(positionIn(map, 6, 9)).toMatchObject({ source: 'http://x.test/b.ts', line: 1 });
    expect(positionIn(map, 7, 0)).toMatchObject({ source: 'http://x.test/b.ts', line: 2 });
  });
  test('sourceRoot, webpack addresses, missing sources and the ignore list', () => {
    const map = readMap({ version: 3, sourceRoot: 'src', sources: ['a.ts', 'webpack://app/./b.ts', null], ignoreList: [1], mappings: 'AAAA,CCAA,CCAA' }, MAP_URL);
    expect(positionIn(map, 1, 0)).toMatchObject({ source: 'http://x.test/assets/src/a.ts', ignored: false });
    expect(positionIn(map, 1, 1)).toMatchObject({ ignored: true });
    expect(positionIn(map, 1, 1)!.source).toContain('b.ts');
    expect(positionIn(map, 1, 2)).toBeUndefined();
  });
  test('an unmapped position gives nothing unless the nearest one is asked for', () => {
    const map = readMap({ version: 3, sources: ['a.ts'], mappings: 'AAAA,E' }, MAP_URL);
    expect(positionIn(map, 1, 3)).toBeUndefined();
    expect(positionIn(map, 1, 3, true)).toMatchObject({ line: 1, column: 0 });
    expect(positionIn(map, 4, 3, true)).toMatchObject({ line: 1, column: 0 });
  });
});

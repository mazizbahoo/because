/** The part of source map version 3 that Because needs: from a place in the bundle to a place in the source. */

interface RawMap {
  version: 3; sources: (string | null)[]; sourcesContent?: (string | null)[]; sourceRoot?: string; mappings: string;
  ignoreList?: number[]; x_google_ignoreList?: number[]; names?: string[];
}
interface Section { offset: { line: number; column: number }; map: RawMap }
export type SourceMapFile = RawMap | { version: 3; sections: Section[] };

interface Source { url?: string; content?: string; ignored: boolean }
/** Column in the bundle, then where it came from. The rest is missing for code a compiler made up. */
type Segment = [column: number, source?: Source, line?: number, col?: number];
export type MapLines = Segment[][];
export interface Position { source: string; line: number; column: number; content?: string; ignored: boolean }

const DIGITS = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]));

function readSection(raw: RawMap, mapUrl: string, into: MapLines, atLine: number, atColumn: number): void {
  const ignored = new Set(raw.ignoreList ?? raw.x_google_ignoreList);
  const root = raw.sourceRoot ? raw.sourceRoot.replace(/\/?$/, '/') : '';
  const sources = raw.sources.map((s, i): Source => {
    let url = s === null ? undefined : s;
    try { if (url !== undefined) url = new URL(root + url, mapUrl).href; } catch { /* keep the name as written */ }
    return { url, content: raw.sourcesContent?.[i] ?? undefined, ignored: ignored.has(i) };
  });
  let source = 0, line = 0, col = 0;
  raw.mappings.split(';').forEach((text, l) => {
    let column = l ? 0 : atColumn;
    const segments = (into[atLine + l] ??= []);
    for (const part of text.split(',')) {
      const fields: number[] = [];
      let value = 0, shift = 0;
      for (const c of part) {
        const digit = DIGITS.get(c) ?? 0;
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else { fields.push(value & 1 ? -(value >>> 1) : value >>> 1); value = shift = 0; }
      }
      if (!fields.length) continue;
      column += fields[0]!;
      if (fields.length > 1) segments.push([column, sources[source += fields[1]!], line += fields[2]!, col += fields[3]!]);
      else segments.push([column]);
    }
  });
}

export function readMap(raw: SourceMapFile, mapUrl: string): MapLines {
  const lines: MapLines = [];
  const sections = 'sections' in raw ? raw.sections : [{ offset: { line: 0, column: 0 }, map: raw }];
  for (const { offset, map } of sections) readSection(map, mapUrl, lines, offset.line, offset.column);
  return lines;
}

/** `line` counts from 1 and `column` from 0. With `nearest`, falls back to the closest mapped code before the position. */
export function positionIn(lines: MapLines, line: number, column: number, nearest = false): Position | undefined {
  for (let l = line - 1; l >= 0 && l > line - 40; l--) {
    const segments = lines[l] ?? [];
    let i = segments.length - 1;
    if (l === line - 1) while (i >= 0 && segments[i]![0] > column) i--;
    for (; i >= 0; i--) {
      const [at, source, original, col] = segments[i]!;
      // Several segments can share a column. The first of them is the one that began there.
      if (i && segments[i - 1]![0] === at && source === undefined) continue;
      if (source?.url !== undefined && !(nearest && l === line - 1 && column - at > 2000))
        return { source: source.url, line: original! + 1, column: col!, content: source.content, ignored: source.ignored };
      if (!nearest) return undefined;
    }
    if (!nearest) return undefined;
  }
  return undefined;
}

import { maskUrl } from './redact';
import { callerOf, callText, isCode, rowsOf, type Row } from './rows';
import type { Explanation, Frame } from './types';

const LIMIT = 1500;

const clip = (text: string, size: number): string => (text.length > size ? `${text.slice(0, size - 1)}…` : text);
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Inline code. The fence is longer than any run of backticks inside, so page text can't end it. */
function code(text: string, size: number): string {
  const inside = clip(oneLine(text), size);
  const longest = Math.max(0, ...Array.from(inside.matchAll(/`+/g), (m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return longest ? `${fence} ${inside} ${fence}` : fence + inside + fence;
}

function bullet(row: Row, e: Explanation, origin: string, size: number): string {
  const label = row.label[0]!.toUpperCase() + row.label.slice(1);
  if (!row.confidence)
    return [`- ${label}: ${clip(row.main, size)}`, ...(row.options ?? []).slice(0, 5).map((o) => `  - ${code(o, size)}`)].join('\n');
  // The whole path here, because an agent has to open the file.
  const source = row.kind === 'source' ? e.source?.value : undefined;
  const frame: Frame | undefined = source?.kind === 'code' ? source.frame : row.frames?.find((f) => !f.library) ?? (row.kind === 'write' ? row.frames?.[0] : undefined);
  const placeOf = (f: Frame): string => code(`${f.file.startsWith(origin) ? f.file.slice(origin.length) : f.file}:${f.line}`, size);
  const caller = row.label === 'requested by' && row.frames ? callerOf(row.frames) : undefined;
  const main = isCode(row.main) ? code(row.main, size) : clip(oneLine(row.main), size);
  const transform = source?.kind === 'response' && source.transform ? `, ${source.transform}` : '';
  const detail = frame ? ` at ${placeOf(frame)}${caller ? `, called by ${code(callText(caller), size)} at ${placeOf(caller)}` : ''}` : !row.detail ? ''
    : row.kind === 'trigger' ? `. ${clip(row.detail, size)}`
      : source?.kind === 'response' ? `, field ${code(row.detail.slice(0, row.detail.length - transform.length), size)}${transform}` : `, ${clip(oneLine(row.detail), size)}`;
  return `- ${label} ${main}${detail} (${row.confidence})`;
}

function write(e: Explanation, url: string, size: number): string {
  const origin = /^\w+:\/\/[^/]+/.exec(url)?.[0] ?? '';
  const rows = rowsOf(e, origin);
  const lines = rows.map((r) => bullet(r, e, origin, size));
  const first = rows.findIndex((r) => r.kind === 'request');
  const count = rows.filter((r) => r.kind === 'request').length;
  // Two rows for each request, except that the first one may have shared its address with the source.
  const start = count % 2 ? 3 : 4;
  if (count > start + 2) lines.splice(first + start, count - start - 2, `- … ${(count - start - 2) / 2} more requests in between`);
  const likely = rows.some((r) => r.confidence === 'likely');
  return [
    `Why ${e.text ? code(e.text, Math.min(size, 90)) : 'this element'} is on the page, traced by Because.`,
    `Element: ${code(e.selector, size)}${url ? ` on ${clip(maskUrl(url), size)}` : ''}`,
    '',
    ...lines,
    ...(e.notes.length || likely ? [''] : []),
    ...e.notes.slice(0, 3).map((n) => `Note: ${clip(oneLine(n), size)}`),
    ...(likely ? ['“Likely” means the value matches but the link itself wasn’t seen. Check it before changing code.'] : []),
  ].join('\n');
}

/** An explanation as short Markdown for a coding agent, never more than 1,500 characters. */
export function asText(e: Explanation, url = ''): string {
  let text = '';
  for (const size of [160, 110, 80, 55, 35]) {
    text = write(e, url, size);
    if (text.length <= LIMIT) return text;
  }
  return clip(text, LIMIT);
}

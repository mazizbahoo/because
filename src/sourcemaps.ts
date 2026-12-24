import { apply, nativeFetch, nativeJSONParse } from './natives';
import { positionIn, readMap, type MapLines } from './tracemap';

export interface Script { text: string; map?: MapLines }
export interface Place { file: string; line: number; col: number; library: boolean; content?: string; nearest: boolean }

const scripts = new Map<string, Promise<Script | undefined>>();

/** Reads only from the page's own origin, usually out of the browser's cache, and only once somebody asks for an explanation. */
async function get(url: string): Promise<string | undefined> {
  if (new URL(url).origin !== location.origin) return undefined;
  const response: Response = await apply(nativeFetch, window, [url, { cache: 'force-cache', signal: AbortSignal.timeout(4000) }]);
  return response.ok ? response.text() : undefined;
}

async function load(file: string): Promise<Script | undefined> {
  const text = await get(file);
  if (text === undefined) return undefined;
  const comments = [...text.matchAll(/^\s*(?:\/\/|\/\*)[#@]\s*sourceMappingURL=(\S+?)\s*(?:\*\/)?\s*$/gm)];
  const address = comments[comments.length - 1]?.[1];
  if (!address) return { text };
  try {
    const inline = /^data:[^,]*?(;base64)?,(.*)$/s.exec(address);
    const json = inline
      ? inline[1] ? new TextDecoder().decode(Uint8Array.from(atob(inline[2]!), (c) => c.charCodeAt(0))) : decodeURIComponent(inline[2]!)
      : await get(new URL(address, file).href);
    if (!json) return { text };
    return { text, map: readMap(nativeJSONParse(json.replace(/^\)\]\}'[^\n]*\n/, '')), inline ? file : new URL(address, file).href) };
  } catch {
    return { text };
  }
}

export function scriptFor(file: string): Promise<Script | undefined> {
  if (!/^https?:/.test(file)) return Promise.resolve(undefined);
  let script = scripts.get(file);
  if (!script) scripts.set(file, (script = load(file).catch(() => undefined)));
  return script;
}

export function originalPlace({ map }: Script, line: number, col: number): Place | undefined {
  if (!map) return undefined;
  const exact = positionIn(map, line, col - 1);
  // Code a compiler made up, such as Svelte's update functions, has no position. The code just before it does.
  const p = exact ?? positionIn(map, line, col - 1, true);
  return p && { file: cleanSource(p.source), line: p.line, col: p.column + 1, library: p.ignored, content: p.content, nearest: !exact };
}

/** `webpack://app/./src/App.jsx?x` and `http://localhost/src/App.jsx` are both `src/App.jsx` to the person who wrote it. */
export const cleanSource = (source: string): string =>
  source.replace(/^webpack:\/\/[^/]*\//, '').replace(/^https?:\/\/[^/]+\//, '').replace(/^(?:\.{0,2}\/)+/, '').replace(/\?.*$/, '');

/** A bundler's output has lines nobody would type. */
export const looksBundled = (text: string, line: number): boolean => (text.split('\n', line)[line - 1]?.length ?? 0) > 400;

// ---- names --------------------------------------------------------------------

const CONTROL = /^(?:if|for|while|switch|catch|with|return|function)$/;

/** Offsets of the `{` still open at `end`, innermost last. Strings, templates and comments are stepped over. */
function openBraces(code: string, end: number): number[] {
  const open: number[] = [];
  const templates: number[] = [];
  let quote = '';
  for (let i = 0; i < end; i++) {
    const c = code[i]!;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      else if (quote === '`' && c === '$' && code[i + 1] === '{') { templates.push(open.length); open.push(++i); quote = ''; }
      // An apostrophe in markup looks like a string that never ends. Real ones end on their line.
      else if (c === '\n' && quote !== '`') quote = '';
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '/' && code[i + 1] === '/' && code[i - 1] !== ':') i = nextOr(code.indexOf('\n', i), end);
    else if (c === '/' && code[i + 1] === '*') i = nextOr(code.indexOf('*/', i + 2), end) + 1;
    else if (c === '{') open.push(i);
    else if (c === '}') {
      open.pop();
      if (templates[templates.length - 1] === open.length) { templates.pop(); quote = '`'; }
    }
  }
  return open;
}
const nextOr = (i: number, otherwise: number): number => (i < 0 ? otherwise : i);

/** Drops a balanced `(…)` from the end of `text`. */
function withoutParams(text: string): string | undefined {
  if (!text.endsWith(')')) return undefined;
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ')') depth++;
    else if (text[i] === '(' && --depth === 0) return text.slice(0, i).trimEnd();
  }
  return undefined;
}
const assignedTo = (text: string): string | undefined => /([\w$]+)\s*(?::[^=,;(){}]+)?[=:]\s*(?:async\s*)?$/.exec(text)?.[1];

function nameBefore(header: string): string | undefined {
  let text = header.trimEnd();
  if (text.endsWith('=>')) {
    text = text.slice(0, -2).trimEnd();
    if (!text.endsWith(')')) text = text.replace(/\)\s*:[^()=]+$/, ')');
    return assignedTo(withoutParams(text) ?? text.replace(/[\w$]+$/, ''));
  }
  const before = withoutParams(text) ?? withoutParams(text.replace(/\)\s*:[^(){}=;]+$/, ')'));
  if (before === undefined) return undefined;
  const declared = /\bfunction\b\s*\*?\s*([\w$]*)$/.exec(before);
  if (declared) return declared[1] || assignedTo(before.slice(0, declared.index));
  const method = /([\w$]+)$/.exec(before)?.[1];
  return method && !CONTROL.test(method) ? method : undefined;
}

/** The name of the function around a position, read from the source. Bundlers throw the original names away. */
export function enclosingFunction(code: string, line: number, column: number): string | undefined {
  let end = 0;
  for (let l = 1; l < line; l++) end = nextOr(code.indexOf('\n', end), code.length - 1) + 1;
  end += column;
  const open = openBraces(code, end);
  const statement = code.slice((open[open.length - 1] ?? -1) + 1, end).split(/;|\n(?=\S)/).pop()!;
  const inline = /([\w$]+)\s*[=:]\s*(?:async\s*)?(?:\([^()]*\)|[\w$]+)\s*=>[^{]*$/.exec(statement);
  if (inline) return inline[1];
  for (const brace of open.reverse()) {
    const name = nameBefore(code.slice(Math.max(0, brace - 600), brace));
    if (name) return name;
  }
  return undefined;
}

/**
 * True when the source has `text` as a string or as markup close to `line`.
 * A string that something is only compared with, as in `status === 'Paid'`, doesn't count.
 */
export function writtenNear(code: string, line: number, text: string, lines = 60): boolean {
  if (text.length < 3 || !/\p{L}{2}/u.test(text)) return false;
  const near = code.split('\n').slice(Math.max(0, line - lines - 1), line + lines).join('\n').replace(/\s+/g, ' ');
  for (let i = near.indexOf(text); i >= 0; i = near.indexOf(text, i + 1)) {
    const before = near.slice(Math.max(0, i - 20), i);
    if (/["'`>] ?$/.test(before) && !/(?:[=!]=|\bcase) ?["'`]$/.test(before) && /^ ?["'`<](?! ?[=!]=)/.test(near.slice(i + text.length))) return true;
  }
  return false;
}

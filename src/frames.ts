import type { Frame } from './types';
import { readStack } from './natives';
import { enclosingFunction, looksBundled, originalPlace, scriptFor } from './sourcemaps';

/** Name our own bundle carries in stack traces, through a `sourceURL` comment. */
export const SELF = 'because-why.js';

const LIBRARY = [
  /(?:^|\/)node_modules\//,
  /\/\.vite\/deps\//,
  /\/@(?:vite|react-refresh|id)(?:\/|$)/,
  /^\0|^(?:\\0|%00)/,
  /^(?:webpack|chrome-extension|moz-extension|safari-web-extension|node):/,
  /^https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|esm\.sh|esm\.run|ga\.jspm\.io|code\.jquery\.com|ajax\.googleapis\.com)\//,
  /(?:^|\/)(?:jquery|react|react-dom|react-dom-client|vue|vue\.runtime|svelte|axios|angular|preact|lodash|moment)(?:[-.](?:\d[\w.]*|min|slim|core|global|esm|umd|browser|cjs|prod|production|development|runtime|bundler|legacy))*\.(?:m|c)?js(?:[?#]|$)/i,
];

export const isLibrary = (file: string): boolean => {
  const webpackOwn = /^webpack:\/\/[^/]*\/(?!.*(?:node_modules|webpack\/(?:bootstrap|runtime)))/.test(file);
  return !webpackOwn && LIBRARY.some((p) => p.test(file));
};

/** Reads a V8 stack trace. Frames without a position, such as `Array.forEach (<anonymous>)`, are dropped. */
export function parseStack(stack: string): Frame[] {
  const frames: Frame[] = [];
  if (typeof stack !== 'string') return frames;
  for (const line of stack.split('\n')) {
    let body = /^\s*at (?:async )?(.*)$/.exec(line)?.[1];
    if (!body) continue;
    let fn = '(anonymous)';
    // Code run through eval has a position inside the eval and the position of the eval call. The second one exists on disk.
    const evaluated = /^(.*?) ?\(?eval at .*?\((\S+:\d+:\d+)\)/.exec(body);
    if (evaluated) {
      fn = evaluated[1] || fn;
      body = evaluated[2]!;
    } else {
      const named = /^(.*?) \((.*)\)$/.exec(body);
      if (named) { fn = named[1]!; body = named[2]!; }
    }
    const place = /^(.+):(\d+):(\d+)$/.exec(body);
    if (!place || place[1] === '<anonymous>') continue;
    const file = place[1]!;
    fn = /\[as ([^\]]+)\]$/.exec(fn)?.[1] ?? fn.replace(/^(?:Object|[Ww]indow|Document|XMLHttpRequest|HTML\w*Element|SVG\w*Element)\.(?!on)/, '');
    frames.push({ fn, file, line: Number(place[2]), col: Number(place[3]), library: isLibrary(file) });
  }
  return frames;
}

export interface ResolvedStack { frames: Frame[]; notes: string[] }

const resolved = new WeakMap<object, Promise<ResolvedStack>>();
/** The original text of the file a resolved frame points into. */
export const contentOf = new WeakMap<Frame, string>();

export function resolveStack(holder: { stack?: string }): Promise<ResolvedStack> {
  let result = resolved.get(holder);
  if (!result) resolved.set(holder, (result = resolve(holder)));
  return result;
}

async function resolve(holder: { stack?: string }): Promise<ResolvedStack> {
  const all = parseStack(readStack(holder)).filter((f) => !f.file.endsWith(SELF));
  // React adds the places in a server component to stacks in the browser. Their files are on the server.
  const raw = all.filter((f) => !f.file.startsWith('about://React/'));
  let unmapped = false;
  const inexact = new Set<Frame>();
  const frames = await Promise.all(raw.map(async (frame): Promise<Frame> => {
    const script = await scriptFor(frame.file);
    if (!script) return frame;
    const place = originalPlace(script, frame.line, frame.col);
    if (!place) {
      if (!frame.library && !script.map && looksBundled(script.text, frame.line)) unmapped = true;
      // Of a page, only its scripts are code. The rest is blanked, so that the line numbers stay right.
      contentOf.set(frame, frame.file !== location.href ? script.text
        : script.text.replace(/^[^]*?<script[^>]*>|<\/script>[^]*?(?:<script[^>]*>|$)/gi, (m) => m.replace(/[^\n]/g, ' ')));
      return frame;
    }
    const named = frame.fn === '(anonymous)' || frame.fn === '<anonymous>' || frame.fn.length <= 2 || looksBundled(script.text, frame.line)
      ? (place.content && enclosingFunction(place.content, place.line, place.col - 1)) || '(anonymous)' : frame.fn;
    const mapped: Frame = {
      fn: named, file: place.file, line: place.line, col: place.col,
      library: place.library || frame.library || isLibrary(place.file),
    };
    if (place.nearest) inexact.add(mapped);
    if (place.content) contentOf.set(mapped, place.content);
    return mapped;
  }));
  const notes: string[] = [];
  if (raw.length < all.length) notes.push('A React server component made this. Where it got its data can only be seen on the server.');
  if (unmapped) notes.push('This code is bundled and has no source map, so the location is the one in the bundle.');
  const own = firstOwnFrame(frames);
  if (own && inexact.has(own)) notes.push('The compiler generated the code that wrote this, so the line is the nearest one it kept a position for.');
  return { frames, notes };
}

/** The first frame the developer wrote. */
export const firstOwnFrame = (frames: Frame[]): Frame | undefined => frames.find((f) => !f.library);

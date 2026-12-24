/**
 * Originals saved before anything is patched. Because uses only these for its own work,
 * so a page that patches the same functions later can't change what Because does.
 */
const g = globalThis as typeof globalThis & Window;

export const apply = Reflect.apply;
export const defineProperty = Object.defineProperty;
export const getDescriptor = Object.getOwnPropertyDescriptor;
export const nativeSetTimeout = g.setTimeout;
export const nativeFetch = g.fetch;
export const nativeJSONParse = JSON.parse;
export const nativeAddEventListener = g.EventTarget?.prototype.addEventListener;
export const nativeRemoveEventListener = g.EventTarget?.prototype.removeEventListener;
export const now = (): number => performance.now();

/** Runs Because's own bookkeeping. A failure in here must never reach the page. */
export function quietly<T>(work: () => T): T | undefined {
  try { return work(); } catch { return undefined; }
}

const ErrorCtor = Error as ErrorConstructor & { stackTraceLimit?: number; prepareStackTrace?: unknown };

/**
 * Remembers the call stack above `below` without formatting it: formatting is the slow part,
 * so it waits until `readStack` is called, which for most writes is never.
 */
export function captureStack(below: Function): { stack?: string } {
  const holder: { stack?: string } = {};
  const limit = ErrorCtor.stackTraceLimit;
  try {
    if (limit !== undefined) ErrorCtor.stackTraceLimit = 30;
    if (ErrorCtor.captureStackTrace) ErrorCtor.captureStackTrace(holder, below);
    else holder.stack = new Error().stack;
  } finally {
    if (limit !== undefined) ErrorCtor.stackTraceLimit = limit;
  }
  return holder;
}

/** Formats a remembered stack in V8's own style, even if the page has installed its own formatter. */
export function readStack(holder: { stack?: string }): string {
  const custom = getDescriptor(ErrorCtor, 'prepareStackTrace');
  if (!custom) return String(holder.stack ?? '');
  try {
    delete (ErrorCtor as { prepareStackTrace?: unknown }).prepareStackTrace;
    return String(holder.stack ?? '');
  } finally {
    defineProperty(ErrorCtor, 'prepareStackTrace', custom);
  }
}

/** True when some JavaScript is already running below the caller, so an event was fired from inside other code. */
export function hasCallerBelow(below: Function): boolean {
  return /\n\s+at /.test(readStack(captureStack(below)));
}

import { context, enterResponse, newRequest, type Req } from './context';
import { collect, LIMITS, nextArrival, store } from './leaves';
import { apply, captureStack, getDescriptor, nativeJSONParse, quietly } from './natives';
import { patchAccessor, patchMethod, type Make } from './patch';

const byResponse = new WeakMap<object, Req>();
const byXhr = new WeakMap<object, { method: string; url: string; opened: Pick<Req, 'context' | 'stack'>; req?: Req; indexed?: boolean }>();
/** Bodies recently read as text. A `JSON.parse` of the same text is how axios and jQuery read a response. */
const bodies: { text: string; req: Req; order: number }[] = [];

/** Reads an address only if that can't run the page's code. Anything else is filled in from the response. */
function addressOf(input: unknown): string {
  const text = typeof input === 'string' ? input : input instanceof URL ? input.href : input instanceof Request ? input.url : undefined;
  return text === undefined ? '' : quietly(() => new URL(text, document.baseURI).href) ?? text;
}
function methodOf(input: unknown, init: unknown): string {
  const own = typeof init === 'object' && init ? getDescriptor(init, 'method')?.value : undefined;
  const method = typeof own === 'string' ? own : input instanceof Request ? input.method : 'GET';
  return method.toUpperCase();
}

function remember(req: Req, value: unknown, order?: number): void {
  const collected = collect({ kind: 'response', req, order }, value);
  if (collected.truncated) req.truncated = true;
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) req.fields = Object.keys(value).slice(0, 30);
  store.add(collected);
}

function rememberText(req: Req, text: string): void {
  bodies.push({ text, req, order: nextArrival() });
  if (bodies.length > 20) bodies.shift();
}

/**
 * Follows a native promise to its result. The page receives the promise this returns, so a rejection
 * nobody handles is still reported as unhandled, and Because runs just before the page's own code.
 */
const then = Promise.prototype.then;
const tap = <T>(promise: Promise<T>, work: (value: T) => void): Promise<T> =>
  apply(then, promise, [(value: T) => { quietly(() => work(value)); return value; }]);

/** What has been read so far of a body that is read in pieces, by its stream, its reader and its iterator. */
interface Pieces { req: Req; text: string; decoder?: TextDecoder }
const inPieces = new WeakMap<object, Pieces>();
const isText = (r: Response): boolean => !/^(?:image|audio|video|font)|octet-stream|pdf|zip|wasm/.test(r.headers.get('content-type') ?? '');

function patchStreams(): void {
  const proto = window.ReadableStream?.prototype;
  if (!proto) return;
  patchAccessor(Response.prototype, 'body', { get: (original) => function (this: Response) {
    const stream = apply(original, this, []);
    quietly(() => {
      const req = byResponse.get(this);
      if (stream && req && !inPieces.has(stream) && isText(this)) inPieces.set(stream, { req, text: '' });
    });
    return stream;
  } });
  const handOn: Make = (original) => function (...args) {
    const next = apply(original, this, args);
    quietly(() => { const p = inPieces.get(this); if (p) inPieces.set(next, p); });
    return next;
  };
  const read: Make = (original) => function (...args) {
    const promise = apply(original, this, args), p = inPieces.get(this);
    return p ? tap(promise, ({ done, value }: ReadableStreamReadResult<unknown>) => {
      if (done) rememberText(p.req, p.text);
      else if (p.text.length > LIMITS.bodyChars) p.req.truncated = true;
      else if (typeof value === 'string') p.text += value;
      else if (value instanceof Uint8Array) p.text += (p.decoder ??= new TextDecoder()).decode(value, { stream: true });
      enterResponse(p.req);
    }) : promise;
  };
  const iterator = quietly(() => Object.getPrototypeOf(new ReadableStream()[Symbol.asyncIterator]()));
  for (const key of ['getReader', 'pipeThrough', 'values', Symbol.asyncIterator]) patchMethod(proto, key, handOn);
  patchMethod(window.ReadableStreamDefaultReader?.prototype, 'read', read);
  patchMethod(iterator, 'next', read);
}

function patchFetch(): void {
  patchMethod(window, 'fetch', (original, self) => function (...args) {
    const req = quietly(() => newRequest(methodOf(args[0], args[1]), addressOf(args[0]), self));
    const promise: Promise<Response> = apply(original, this, args);
    return req ? tap(promise, (response) => {
      req.status = response.status;
      req.url ||= response.url;
      byResponse.set(response, req);
    }) : promise;
  });
  patchMethod(Response.prototype, 'clone', (original) => function (this: Response) {
    const copy = apply(original, this, []);
    quietly(() => { const req = byResponse.get(this); if (req) byResponse.set(copy, req); });
    return copy;
  });
  const body = (use?: (req: Req, value: any, response: Response) => void): Make => (original) => function (this: Response) {
    const promise = apply(original, this, []);
    const req = byResponse.get(this);
    return req ? tap(promise, (value) => { use?.(req, value, this); enterResponse(req); }) : promise;
  };
  patchMethod(Response.prototype, 'json', body((req, value) => remember(req, value)));
  patchMethod(Response.prototype, 'text', body(rememberText));
  for (const key of ['arrayBuffer', 'bytes'])
    patchMethod(Response.prototype, key, body((req, value, r) => { if (isText(r) && value.byteLength <= LIMITS.bodyChars) rememberText(req, new TextDecoder().decode(value)); }));
  patchMethod(Response.prototype, 'blob', body((req, value) => { byResponse.set(value, req); }));
  patchMethod(Blob.prototype, 'text', body(rememberText));
  patchMethod(Response.prototype, 'formData', body());
  patchStreams();
}

function patchXhr(): void {
  const proto = window.XMLHttpRequest?.prototype;
  patchMethod(proto, 'open', (original, self) => function (this: XMLHttpRequest, ...args: any[]) {
    const result = apply(original, this, args);
    quietly(() => byXhr.set(this, { method: methodOf(undefined, { method: args[0] }), url: addressOf(args[1]), opened: { context: context(), stack: captureStack(self) } }));
    return result;
  });
  patchMethod(proto, 'send', (original, self) => function (...args) {
    quietly(() => { const x = byXhr.get(this); if (x) x.req = newRequest(x.method, x.url, self, x.opened); });
    return apply(original, this, args);
  });
  // Handlers can be attached before Because sees the request, so the moment a body is read is the reliable signal.
  const read: Make = (original) => function (this: XMLHttpRequest) {
    const value = apply(original, this, []);
    quietly(() => {
      const x = byXhr.get(this);
      if (!x?.req || this.readyState !== 4) return;
      x.req.status = this.status;
      x.req.url ||= this.responseURL;
      if (!x.indexed) {
        x.indexed = true;
        if (typeof value === 'string') rememberText(x.req, value);
        else if (this.responseType === 'json') remember(x.req, value);
      }
      enterResponse(x.req);
    });
    return value;
  };
  patchAccessor(proto, 'response', { get: read });
  patchAccessor(proto, 'responseText', { get: read });
}

function patchParse(): void {
  patchMethod(JSON, 'parse', (original) => function (this: unknown, ...args: any[]) {
    const value = apply(original, this, args);
    quietly(() => {
      const text = args[0];
      if (typeof text !== 'string') return;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i]!;
        // Same length first, because comparing two large different strings is slow.
        if (b.text.length === text.length && b.text === text) {
          bodies.splice(i, 1);
          remember(b.req, args.length > 1 && args[1] ? nativeJSONParse(text) : value, b.order);
          return;
        }
      }
    });
    return value;
  });
}

/** Bodies that were read as text and never parsed can still hold the answer. */
export function rememberUnparsed(): void {
  for (const { text, req, order } of bodies.splice(0))
    quietly(() => remember(req, text.length <= 1_000_000 ? quietly(() => nativeJSONParse(text)) ?? text : text.slice(0, 1_000_000), order));
}

export function installNetwork(): void {
  if (typeof window.fetch === 'function') patchFetch();
  patchXhr();
  patchParse();
}
export const resetNetwork = (): void => { bodies.length = 0; };

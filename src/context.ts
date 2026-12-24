import type { Trigger } from './types';
import {
  apply, captureStack, getDescriptor, hasCallerBelow, nativeAddEventListener, nativeRemoveEventListener, now, quietly,
} from './natives';
import { patchMethod, type Make } from './patch';

/** What the page's JavaScript is reacting to at this moment. */
export interface Context {
  readonly trigger: Trigger;
  /** Responses being handled, newest first. More than one means they can't be told apart. */
  readonly requests: readonly Req[];
  readonly hops: number;
}

/** A request as it is remembered while the page runs. */
export interface Req {
  id: number;
  method: string;
  url: string;
  status?: number;
  at: number;
  context: Context;
  parent?: Req;
  stack: { stack?: string };
  /** Set when the body was too large to read in full. */
  truncated?: boolean;
  /** Top-level field names, to help when a field turns out to be missing. */
  fields?: string[];
}

const LOAD: Context = { trigger: { kind: 'load' }, requests: [], hops: 0 };
const UNKNOWN: Context = { trigger: { kind: 'unknown' }, requests: [], hops: 0 };

let base: Context = LOAD;
let current: Context = LOAD;
let channel: MessageChannel | undefined;
let pending = 0;

/**
 * The event being handled right now, read through the browser's own getter. The browser keeps it set
 * while a listener and the microtasks it started are running, and clears it after that.
 */
const eventGetter = typeof window === 'undefined' ? undefined : getDescriptor(window, 'event')?.get;
const eventNow = (): Event | undefined => eventGetter && apply(eventGetter, window, []);
/** The event that was being handled when `current` began, and one fired from inside it. */
let began: Event | undefined, nested: Event | undefined;

/**
 * The context of the code that is running. Another task can start before the message that ends a context
 * arrives, and it is recognisable by the event it handles. An untrusted event was fired by code, so it is inside.
 */
export function context(): Context {
  if (current === base) return base;
  const event = eventNow();
  return event === began || (event && (event === nested || !event.isTrusted)) ? current : base;
}

/**
 * Makes `next` the current context until the running task and all its microtasks are over.
 * Native `await` can't be patched, but everything it resumes runs in those microtasks,
 * and a message posted now arrives after them.
 */
export function enter(next: Context): void {
  current = next;
  began = eventNow();
  nested = undefined;
  if (next === base || !channel) return;
  pending++;
  channel.port2.postMessage(0);
}

export function enterResponse(req: Req): void {
  const before = context().requests;
  if (before[0] === req) return;
  // Another response is still being handled. Which one a write belongs to is then unclear, so remember both.
  enter({ trigger: req.context.trigger, requests: [req, ...before.slice(0, 4)], hops: 0 });
}

/** The context a storage read belongs to. A new one is made when the task has none, so reads and writes in one task can be paired. */
export function taskContext(): Context {
  if (context() === base) enter({ ...base });
  return current;
}

// ---- events -----------------------------------------------------------------

const EVENTS = [
  'click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'input', 'change', 'keydown', 'keyup', 'pointerdown', 'pointerup',
  'mousedown', 'mouseup', 'touchstart', 'touchend', 'focusin', 'focusout', 'mouseover', 'mouseout', 'wheel', 'scroll',
  'focus', 'blur', 'select', 'beforeinput', 'toggle', 'beforetoggle', 'invalid', 'reset', 'close', 'cancel', 'drop', 'paste', 'popstate', 'hashchange', 'visibilitychange', 'online', 'offline', 'storage',
];
/** Events that fire often, or that code can cause. They don't show that a person has started using the page. */
const PASSIVE_EVENTS = new Set(['focus', 'blur', 'select', 'toggle', 'beforetoggle', 'invalid', 'close', 'cancel', 'mouseover', 'mouseout', 'scroll', 'wheel', 'focusin', 'focusout', 'visibilitychange', 'online', 'offline', 'storage']);
const INTERACTIVE = 'button,a,label,summary,select,input,textarea,option,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[onclick]';

const short = (text: string | null | undefined): string => {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > 40 ? `${t.slice(0, 39)}…` : t;
};

/** A name a person would recognise the element by. Never the content of a form field. */
export function labelOf(target: EventTarget | null): string {
  if (!(target instanceof Element)) return target instanceof Document ? 'the page' : 'the window';
  const interactive = target.closest(INTERACTIVE);
  const el = interactive ?? target;
  const field = el as HTMLInputElement;
  const isField = /^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  const id = el.id ? `#${el.id}` : '';
  return (
    short(el.getAttribute('aria-label')) ||
    (isField ? short(field.labels?.[0]?.textContent) || (/^(?:submit|button|reset)$/.test(field.type) ? short(field.value) : '') : interactive || (el.textContent ?? '').trim().length <= 40 ? short(el.textContent) : '') ||
    short(el.getAttribute('title')) || short(el.getAttribute('alt')) || short(el.querySelector('img[alt]')?.getAttribute('alt')) ||
    short(el.getAttribute('placeholder')) || short(el.getAttribute('name')) || `${el.tagName.toLowerCase()}${id}`
  );
}

let ownUi: ((e: Event) => boolean) | undefined;
/** Events inside Because's own panel are not the page's. */
export const ignoreEvents = (test: (e: Event) => boolean): void => { ownUi = test; };

const onEvent = { handler(event: Event): void {
  quietly(() => {
    if (ownUi?.(event) || (event instanceof KeyboardEvent && /^(?:Alt|Control|Shift|Meta)$/.test(event.key))) return;
    // An event fired by running code, such as focus() inside a click handler, belongs to whatever started that code.
    if (current !== base && hasCallerBelow(onEvent.handler)) { nested = event; return; }
    if (event.isTrusted && !PASSIVE_EVENTS.has(event.type)) base = UNKNOWN;
    const target = event.composedPath()[0] ?? event.target;
    let trigger: Trigger | undefined;
    enter({
      get trigger() { return (trigger ??= { kind: 'event', type: event.type, label: labelOf(target) }); },
      requests: [], hops: 0,
    });
    // The browser hides events inside a shadow root from `window.event`.
    began = target instanceof Node && target.getRootNode() instanceof ShadowRoot ? undefined : event;
    // The label must be read before a handler changes the text. Hovering and scrolling fire too often to pay for that.
    if (!PASSIVE_EVENTS.has(event.type)) void current.trigger;
  });
} };

// ---- timers -----------------------------------------------------------------

const seconds = (ms: number): string => (ms < 1000 ? `${ms} ms` : `${Number((ms / 1000).toFixed(1))} s`);

function patchTimers(): void {
  const later = (label: (delay: number) => string | undefined): Make => (original) =>
    function (...args) {
      const [callback, ...rest] = args;
      if (typeof callback !== 'function') return apply(original, this, args);
      const started = context();
      const hops = started.hops + 1;
      const timer = quietly(() => label(Number(rest[0]) || 0));
      const byTimer = timer !== undefined && (started.trigger.kind !== 'event' || hops > 3);
      const next: Context = byTimer ? { trigger: { kind: 'timer', label: timer }, requests: started.requests, hops }
        : started.requests.length || started.trigger.kind === 'event' ? { trigger: started.trigger, requests: started.requests, hops }
        : base;
      const run = function (this: unknown, ...args: unknown[]) {
        quietly(() => enter(next));
        return apply(callback as Function, this, args);
      };
      return apply(original, this, [run, ...rest]);
    };
  patchMethod(window, 'setInterval', later((d) => `every ${seconds(d)}`));
  patchMethod(window, 'setTimeout', later((d) => (d >= 1000 ? `after ${seconds(d)}` : undefined)));
  patchMethod(window, 'requestAnimationFrame', later(() => undefined));
  patchMethod(window, 'requestIdleCallback', later(() => undefined));
}

// ---- lifecycle --------------------------------------------------------------

export function installContext(late: boolean): void {
  base = current = late ? UNKNOWN : LOAD;
  channel = new MessageChannel();
  channel.port1.onmessage = () => { if (--pending === 0) current = base; };
  for (const type of EVENTS) apply(nativeAddEventListener, window, [type, onEvent.handler, { capture: true, passive: true }]);
  patchTimers();
}

export function uninstallContext(): void {
  for (const type of EVENTS) apply(nativeRemoveEventListener, window, [type, onEvent.handler, { capture: true }]);
  channel?.port1.close();
  channel = undefined;
  pending = 0;
}

let nextRequest = 0;
export function newRequest(method: string, url: string, below: Function, opened?: Pick<Req, 'context' | 'stack'>): Req {
  const sent = context();
  // Code can wait for something between open() and send(), as axios does for cookies. The cause is then where it was opened,
  // even if a timer happens to run in between.
  const started = opened && (sent === base || (sent.trigger.kind !== 'event' && opened.context.trigger.kind === 'event')) ? opened.context : sent;
  return {
    id: ++nextRequest, method, url, at: now(), context: started, stack: opened?.stack ?? captureStack(below),
    ...(started.requests.length === 1 ? { parent: started.requests[0] } : {}),
  };
}

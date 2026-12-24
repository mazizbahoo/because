import { context, type Context } from './context';
import { arrivalCount } from './leaves';
import { apply, captureStack, quietly } from './natives';
import { patchAccessor, patchMethod, type Make } from './patch';

/** One observed change to the page. */
export interface Write {
  context: Context;
  stack: { stack?: string };
  /** How much data had arrived by then. */
  order: number;
  /** Copied out of the page's own HTML by code, for example from a `<template>`. */
  fromHtml?: true;
}
export type Attribute = 'src' | 'srcset' | 'href' | 'value' | 'class' | 'alt' | 'title' | 'placeholder' | 'aria-label';

const nodes = new WeakMap<Node, Write>();
const attributes = new WeakMap<Element, Partial<Record<Attribute, Write>>>();
const ATTRIBUTES = new Set<string>(['src', 'srcset', 'href', 'value', 'class', 'alt', 'title', 'placeholder', 'aria-label']);

let paused = 0;
/** Because's own panel is never traced. */
export function untraced<T>(work: () => T): T {
  paused++;
  try { return work(); } finally { paused--; }
}

const write = (below: Function): Write => ({ context: context(), stack: captureStack(below), order: arrivalCount() });

/** The write that produced a node: its own, or the nearest one that created the markup around it. */
export function writeOf(node: Node | null): Write | undefined {
  for (let n = node; n; n = n.parentNode ?? (n as ShadowRoot).host ?? null) {
    const w = nodes.get(n);
    if (w) return w;
  }
  return undefined;
}
export const attributeWrite = (el: Element, name: Attribute): Write | undefined => attributes.get(el)?.[name];

const proto = (name: string): object | undefined => (window as any)[name]?.prototype;

/** Wraps a function so that `record` runs after it succeeds. */
const after = (record: (self: any, w: () => Write, args: any[], result: any) => void): Make => (original, self) =>
  function (...args) {
    const result = apply(original, this, args);
    if (!paused) quietly(() => record(this, () => write(self), args, result));
    return result;
  };

/** Marks each new child, because later children of the same parent may come from elsewhere. */
function markChildren(parent: Node, w: Write): void {
  for (let c = parent.firstChild; c; c = c.nextSibling) nodes.set(c, w);
}

function markText(self: Node, w: () => Write): void {
  const mark = w();
  nodes.set(self, mark);
  if (self.firstChild) markChildren(self, mark);
}

function patchText(): void {
  for (const [name, key] of [['Node', 'textContent'], ['Node', 'nodeValue'], ['CharacterData', 'data'], ['HTMLElement', 'innerText']] as const)
    patchAccessor(proto(name), key, { set: after((self, w) => markText(self, w)) });
  for (const key of ['appendData', 'insertData', 'replaceData', 'deleteData'])
    patchMethod(proto('CharacterData'), key, after((self, w) => nodes.set(self, w())));
  patchMethod(proto('Document'), 'createTextNode', after((_self, w, _args, node) => nodes.set(node, w())));
}

function patchMarkup(): void {
  const inner = after((self, w) => {
    const mark = w();
    nodes.set(self, mark);
    markChildren(self instanceof HTMLTemplateElement ? self.content : self, mark);
  });
  for (const name of ['Element', 'ShadowRoot']) {
    patchAccessor(proto(name), 'innerHTML', { set: inner });
    patchMethod(proto(name), 'setHTMLUnsafe', inner);
  }
  for (const [name, key] of [['Element', 'outerHTML'], ['HTMLElement', 'outerText']] as const)
    patchAccessor(proto(name), key, { set: inserting(() => 'replace') });
  const beside = { beforebegin: 'before', afterbegin: 'first', beforeend: 'last', afterend: 'after' } as const;
  for (const key of ['insertAdjacentHTML', 'insertAdjacentText', 'insertAdjacentElement'])
    patchMethod(proto('Element'), key, inserting((args) => beside[String(args[0]).toLowerCase() as keyof typeof beside]));
}

type Place = 'before' | 'after' | 'first' | 'last' | 'replace' | 'all';

/** Marks whatever a call puts at `place`. Nodes that were already on the page are only being moved. */
const inserting = (placeOf: (args: any[]) => Place | undefined): Make => (original, self) =>
  function (this: Node, ...args) {
    if (paused) return apply(original, this, args);
    const site = quietly(() => {
      const place = placeOf(args);
      const parent = place === 'first' || place === 'last' || place === 'all' ? this : this.parentNode;
      if (!place || !parent) return undefined;
      const left = place === 'last' ? parent.lastChild : place === 'before' || place === 'replace' ? this.previousSibling : place === 'after' ? this : null;
      const right = place === 'first' ? parent.firstChild : place === 'after' || place === 'replace' ? this.nextSibling : place === 'before' ? this : null;
      return { parent, left, right, moved: new Set(args.filter((a) => a instanceof Node && a.isConnected)) };
    });
    const result = apply(original, this, args);
    if (site) quietly(() => {
      const { parent, left, right, moved } = site;
      let mark: Write | undefined;
      for (let c = left?.parentNode === parent ? left.nextSibling : parent.firstChild; c && c !== right; c = c.nextSibling)
        if (!moved.has(c) && needsMark(c)) nodes.set(c, (mark ??= write(self)));
    });
    return result;
  };

/**
 * Most inserted elements were filled through one of the other patches and need no mark of their own.
 * The rest are plain strings, empty elements and content that arrived some other way, such as through DOMParser.
 */
const needsMark = (node: Node): boolean => !nodes.has(node) && !(node.firstChild && nodes.has(node.firstChild));

function patchInsert(): void {
  const one: Make = (original, self) => function (...args) {
    const node = args[0];
    const fresh = !paused && node instanceof Node && !node.isConnected
      ? (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? Array.from(node.childNodes) : [node]).filter(needsMark) : [];
    const result = apply(original, this, args);
    if (fresh.length) quietly(() => { const mark = write(self); for (const n of fresh) nodes.set(n, mark); });
    return result;
  };
  for (const key of ['appendChild', 'insertBefore', 'replaceChild']) patchMethod(proto('Node'), key, one);
  patchMethod(proto('Range'), 'insertNode', one);
  for (const name of ['Element', 'Document', 'DocumentFragment'])
    for (const [key, place] of [['append', 'last'], ['prepend', 'first'], ['replaceChildren', 'all']] as const)
      patchMethod(proto(name), key, inserting(() => place));
  for (const name of ['Element', 'CharacterData'])
    for (const [key, place] of [['before', 'before'], ['after', 'after'], ['replaceWith', 'replace']] as const)
      patchMethod(proto(name), key, inserting(() => place));
}

function patchClone(): void {
  const cloned = (sourceOf: (self: any, args: any[]) => Node) => after((self, w, args, copy: Node) => {
    const source = sourceOf(self, args);
    if (!copy.firstChild && copy.nodeType === Node.ELEMENT_NODE) return;
    const known = writeOf(source);
    const mark = known ?? { ...w(), fromHtml: true as const };
    if (copy.nodeType === Node.DOCUMENT_FRAGMENT_NODE) markChildren(copy, mark);
    else nodes.set(copy, mark);
    // Parts that were written separately keep their own marks. Large trees are not worth walking on every clone.
    let budget = 200;
    const walk = (from: Node, to: Node): void => {
      for (let a = from.firstChild, b = to.firstChild; a && b && budget-- > 0; a = a.nextSibling, b = b.nextSibling) {
        const own = nodes.get(a);
        if (own) nodes.set(b, own);
        walk(a, b);
      }
    };
    walk(source, copy);
  });
  patchMethod(proto('Node'), 'cloneNode', cloned((self) => self));
  patchMethod(proto('Document'), 'importNode', cloned((_self, args) => args[0]));
}

function patchAttributes(): void {
  const mark = (el: Element, name: string, w: () => Write): void => {
    const known = attributes.get(el);
    if (known) known[name as Attribute] = w();
    else attributes.set(el, { [name]: w() });
  };
  patchMethod(proto('Element'), 'setAttribute', after((self, w, args) => {
    const name = String(args[0]).toLowerCase();
    if (ATTRIBUTES.has(name)) mark(self, name, w);
  }));
  for (const [name, key, attribute] of [
    ['HTMLImageElement', 'src'], ['HTMLImageElement', 'srcset'], ['HTMLImageElement', 'alt'], ['HTMLSourceElement', 'src'], ['HTMLSourceElement', 'srcset'],
    ['HTMLMediaElement', 'src'], ['HTMLIFrameElement', 'src'], ['HTMLAnchorElement', 'href'],
    ['HTMLInputElement', 'value'], ['HTMLInputElement', 'placeholder'], ['HTMLTextAreaElement', 'value'], ['HTMLSelectElement', 'value'],
    ['Element', 'className', 'class'], ['HTMLElement', 'title'], ['Element', 'ariaLabel', 'aria-label'],
  ] as [string, string, string?][])
    patchAccessor(proto(name), key, { set: after((self, w) => mark(self, attribute ?? key, w)) });
}

/** Records that a person typed into a field, which replaces whatever code last put there. */
export function forgetAttribute(el: Element, name: Attribute): void {
  const known = attributes.get(el);
  if (known) delete known[name];
}

export function installSinks(): void {
  patchText();
  patchMarkup();
  patchInsert();
  patchClone();
  patchAttributes();
}

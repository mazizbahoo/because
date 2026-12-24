import css from './panel.css';
import { ignoreEvents } from './context';
import { asText } from './copy';
import { branchOf, explainElement } from './explain';
import { branchPath, type Branch, type Leaf } from './leaves';
import { apply, nativeAddEventListener, nativeRemoveEventListener, nativeSetTimeout, quietly } from './natives';
import { maskRaw } from './redact';
import { fileName, isCode, pathText, rawText, rowsOf, type Row } from './rows';
import { untraced } from './sinks';
import type { Explanation } from './types';

const MARGIN = 8;
const SVG = 'http://www.w3.org/2000/svg';

let host: HTMLElement | undefined;
let outline: HTMLElement, lead: SVGPathElement, panel: HTMLElement;
let shownFor: Element | undefined;
let focusBefore: Element | null = null;
let stopFollowing = false;

type Child = Node | string | undefined | false;
function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') apply(nativeAddEventListener, el, [k, v]);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}

function mount(): HTMLElement {
  if (host?.isConnected) return host;
  host = h('because-panel', { popover: 'manual' });
  const root = host.attachShadow({ mode: 'open' });
  // A constructed style sheet is allowed under a strict Content Security Policy, a <style> element isn't.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  root.adoptedStyleSheets = [sheet];
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'lead');
  svg.setAttribute('aria-hidden', 'true');
  lead = document.createElementNS(SVG, 'path');
  lead.setAttribute('pathLength', '1');
  svg.append(lead);
  outline = h('div', { class: 'outline', hidden: true });
  panel = h('section', { class: 'panel', role: 'dialog', tabindex: -1, hidden: true });
  root.append(outline, panel, svg);
  // Keys and clicks in the panel are not meant for the page's shortcuts or its "clicked outside" handlers.
  for (const type of [...Object.keys(handlers), 'focusin', 'focusout', 'wheel', 'pointermove'])
    if (type !== 'blur') apply(nativeAddEventListener, host, [type, (e: Event) => e.stopPropagation(), { passive: true }]);
  document.documentElement.append(host);
  // The top layer keeps the panel above the page's own dialogs.
  quietly(() => (host as HTMLElement & { showPopover?(): void }).showPopover?.());
  return host;
}

const isOurs = (e: Event): boolean => !!host && e.composedPath().includes(host);

// ---- drawing --------------------------------------------------------------------

function jsonAround(branch: Branch, leaf: Leaf | undefined): HTMLElement {
  const items: { key: string | number; text: string; hit: boolean }[] = [
    ...branch.leaves.map((l) => ({ key: l.key!, text: rawText(maskRaw(`${branchPath(branch)}.${l.key}`, l.value)), hit: l === leaf })),
    ...branch.branches.map((b) => ({ key: b.key, text: b.array ? `[ ${b.leaves.length + b.branches.length} items ]` : '{ … }', hit: false })),
  ];
  const at = Math.max(0, items.findIndex((i) => i.hit) - 6);
  const shown = items.slice(at, at + 14);
  const [open, close] = branch.array ? ['[', ']'] : ['{', '}'];
  const line = (i: (typeof items)[number]): Child[] => {
    const text = branch.array ? i.text : `${i.key}: ${i.text}`;
    return ['  ', i.hit ? h('mark', {}, text) : text, '\n'];
  };
  return h('pre', { tabindex: 0, 'aria-label': 'The response around this field' },
    branch.parent ? `${pathText(branchPath(branch))} ${open}\n` : `${open}\n`, at > 0 && '  …\n', ...shown.flatMap(line), items.length > at + 14 && '  …\n', close);
}

function framesList(row: Row): HTMLElement {
  return h('pre', { tabindex: 0, 'aria-label': 'Call stack' }, ...row.frames!.flatMap((f): Child[] => [
    h('span', f.library ? { class: 'lib' } : {}, `${f.fn}  ${f.library ? fileName(f.file) : f.file}:${f.line}`), '\n']));
}

function rowElement(row: Row, next: Row | undefined, e: Explanation, index: number): HTMLElement {
  const data = branchOf.get(e);
  const more = row.kind === 'source' && data ? () => jsonAround(data.branch, data.leaf) : row.frames?.length ? () => framesList(row) : undefined;
  const state = (r: Row | undefined) => (!r ? '' : r.confidence === 'confirmed' ? 'sure' : r.confidence ?? 'lost');
  const li = h('li', { class: `${state(row)}${next ? ` to-${state(next)}` : ''}` }, h('i', { class: 'knot' }));
  const content = [
    h('span', { class: 'top' }, h('span', {}, row.label), row.confidence && h('span', {}, row.confidence)),
    h('span', { class: `main${isCode(row.main) ? ' code' : ''}` }, row.main),
    row.detail && h('span', { class: `detail${row.kind === 'trigger' || row.main.startsWith('what you') ? '' : ' code'}` }, row.detail),
    ...(row.options ?? []).map((o) => h('span', { class: 'options' }, o)),
  ];
  if (!more) {
    li.append(h('div', { class: 'row', tabindex: index ? -1 : 0 }, ...content));
    return li;
  }
  let opened: HTMLElement | undefined;
  const button = h('button', { class: 'row', type: 'button', 'aria-expanded': 'false', tabindex: index ? -1 : 0, click: () => untraced(() => {
    if (opened) { opened.remove(); opened = undefined; } else li.append((opened = more()));
    button.setAttribute('aria-expanded', String(!!opened));
    place();
  }) }, ...content);
  li.append(button);
  return li;
}

function draw(e: Explanation): void {
  const rows = rowsOf(e, location.origin);
  const shown = e.text.length > 90 ? `${e.text.slice(0, 89)}…` : e.text;
  panel.replaceChildren(
    h('header', {},
      h('h2', { id: 'title' }, shown ? `“${shown}” ` : 'This element ', h('span', {}, 'because…')),
      h('button', { class: 'close', type: 'button', 'aria-label': 'Close', click: close }, '×')),
    h('div', { class: 'body' },
      h('ol', {}, ...rows.map((r, i) => rowElement(r, rows[i + 1], e, i))),
      ...e.notes.map((n) => h('p', { class: 'note' }, n))),
    h('footer', {}, copyButton(e)),
  );
  panel.setAttribute('aria-labelledby', 'title');
}

// ---- placing ----------------------------------------------------------------------

/** Puts the panel where the element stays visible: right, left, below, above, and as a sheet on a phone. */
function place(): void {
  if (!shownFor || panel.hidden) return;
  const r = shownFor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  Object.assign(outline.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
  const sheet = vw < 520;
  panel.classList.toggle('sheet', sheet);
  panel.style.width = sheet ? `${vw}px` : '';
  panel.style.maxWidth = sheet ? '100vw' : '';
  panel.style.maxHeight = sheet ? `${Math.round(vh * 0.62)}px` : '';
  const { width, height } = panel.getBoundingClientRect();
  const clamp = (v: number, max: number) => Math.max(MARGIN, Math.min(v, max));
  let left: number, top: number;
  const gap = 34;
  if (sheet) {
    left = 0;
    const atTop = r.bottom > vh - height && r.top > vh - r.bottom;
    panel.classList.toggle('top', atTop);
    top = atTop ? 0 : vh - height;
  } else if (r.right + gap + width <= vw - MARGIN || r.left - gap - width >= MARGIN) {
    left = r.right + gap + width <= vw - MARGIN ? r.right + gap : r.left - gap - width;
    top = clamp(r.top - 14, vh - height - MARGIN);
  } else {
    left = clamp(r.left, vw - width - MARGIN);
    const below = vh - r.bottom, above = r.top;
    top = below >= height + gap || below >= above ? clamp(r.bottom + gap, vh - height - MARGIN) : clamp(r.top - gap - height, vh - height - MARGIN);
  }
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px` });

  // The thread leaves the outline on the side that faces the panel, bends only in the gap, and joins the thread inside at the title.
  const y = r.top + r.height / 2, x = Math.min(r.left + r.width / 2, r.left + 40);
  const knot = left + 20.25, title = top + 30;
  let d = '';
  if (left >= r.right) {
    const start = r.right + 4, half = (left - start) / 2;
    d = `M${start},${y} C${start + half},${y} ${left - half},${title} ${left},${title} H${knot}`;
  } else if (left + width <= r.left) {
    const start = r.left - 4, edge = left + width, level = clampBetween(y, top + 20, top + height - 20), half = (start - edge) / 2;
    d = `M${start},${y} C${start - half},${y} ${edge + half},${level} ${edge},${level}`;
  } else if (top >= r.bottom) {
    const start = r.bottom + 4, half = Math.max(10, (top - start) / 2);
    d = `M${x},${start} C${x},${start + half} ${knot},${top - half} ${knot},${Math.max(top, start)} V${title}`;
  } else if (top + height <= r.top) {
    const start = r.top - 4, edge = top + height, half = (start - edge) / 2;
    d = `M${x},${start} C${x},${start - half} ${knot},${edge + half} ${knot},${edge}`;
  }
  lead.setAttribute('d', d);
}
const clampBetween = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, max));

/** Keeps the outline and the thread on the element while the page scrolls or moves underneath. */
function follow(): void {
  let last = '';
  stopFollowing = false;
  const step = (): void => {
    if (stopFollowing || !shownFor) return;
    quietly(() => {
      const r = shownFor!.getBoundingClientRect();
      const now = `${r.x},${r.y},${r.width},${r.height},${innerWidth},${innerHeight}`;
      if (now !== last) { last = now; untraced(place); }
    });
    apply(nativeSetTimeout, window, [step, 60]);
  };
  step();
}

// ---- opening and closing ------------------------------------------------------------

async function toClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* An insecure page has no clipboard API, and a browser may refuse. */ }
  const box = h('textarea', { 'aria-label': 'Text for AI', readonly: true, rows: 6, spellcheck: 'false' }) as HTMLTextAreaElement;
  untraced(() => {
    box.value = text;
    panel.querySelector('footer')!.append(box);
    box.focus();
    box.select();
  });
  const done = quietly(() => document.execCommand('copy')) ?? false;
  if (done) untraced(() => box.remove());
  else untraced(place);
  return done;
}

function copyButton(e: Explanation): HTMLElement {
  const button = h('button', { class: 'copy', type: 'button', click: async () => {
    const done = await toClipboard(asText(e, location.href));
    untraced(() => {
      button.textContent = done ? 'Copied' : 'Press Ctrl+C or ⌘C to copy';
      if (done) button.focus({ preventScroll: true });
    });
    if (done) apply(nativeSetTimeout, window, [() => untraced(() => { button.textContent = 'Copy for AI'; }), 1800]);
  } }, 'Copy for AI');
  return button;
}

let opening = 0;
export async function open(target: Element): Promise<Explanation> {
  const turn = ++opening;
  if (!shownFor) hover(target);
  const e = await explainElement(target);
  // Another element was asked about, or the panel was closed, while a source map was loading.
  if (turn !== opening) return e;
  untraced(() => {
    mount();
    const active = document.activeElement;
    if (active !== host) focusBefore = active;
    shownFor = target;
    draw(e);
    panel.hidden = false;
    outline.hidden = false;
    outline.className = 'outline';
    place();
    panel.querySelector<HTMLElement>('.row')?.focus({ preventScroll: true });
  });
  follow();
  return e;
}

export function close(): void {
  opening++;
  if (!host || !shownFor) return;
  untraced(() => {
    panel.hidden = true;
    outline.hidden = true;
    lead.removeAttribute('d');
    stopFollowing = true;
    shownFor = undefined;
    (focusBefore as HTMLElement | null)?.focus?.({ preventScroll: true });
    focusBefore = null;
  });
}

function hover(el: Element | undefined): void {
  if (shownFor) return;
  untraced(() => {
    if (!el) { if (host) outline.hidden = true; return; }
    mount();
    const r = el.getBoundingClientRect();
    outline.className = 'outline hover';
    outline.hidden = false;
    Object.assign(outline.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
  });
}

function onRowKeys(e: KeyboardEvent): void {
  if (!/^(?:Arrow(?:Up|Down)|Home|End)$/.test(e.key)) return;
  const rows = Array.from(panel.querySelectorAll<HTMLElement>('.row'));
  const at = rows.indexOf(host!.shadowRoot!.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : clampBetween(at + (e.key === 'ArrowDown' ? 1 : -1), 0, rows.length - 1);
  untraced(() => rows.forEach((r, i) => { r.tabIndex = i === to ? 0 : -1; }));
  rows[to]!.focus();
}

// ---- pointing -----------------------------------------------------------------------

const targetOf = (e: Event): Element | undefined => {
  const t = e.composedPath()[0];
  return t instanceof Element ? t : t instanceof Text ? t.parentElement ?? undefined : undefined;
};
const swallow = (e: Event): void => { e.preventDefault(); e.stopImmediatePropagation(); };

/** The element an Alt press or a long press began on. While set, the page doesn't see the rest of the gesture. */
let pressed: Element | undefined;
let lastPoint: [number, number] | undefined;
let longPress: { timer: number; x: number; y: number; fired: boolean } | undefined;
const LONG_PRESS = 550;

const handlers: Record<string, (e: any) => void> = {
  pointerdown(e: PointerEvent) {
    pressed = undefined;
    if (!e.altKey || e.button !== 0) return;
    pressed = targetOf(e);
    swallow(e);
  },
  pointerup(e: PointerEvent) {
    if (!pressed) return;
    swallow(e);
    void open(pressed).catch(() => undefined);
  },
  mousedown(e: MouseEvent) { if (pressed) swallow(e); },
  mouseup(e: MouseEvent) { if (pressed) swallow(e); },
  click(e: MouseEvent) {
    if (pressed || (longPress?.fired && !e.altKey)) { pressed = undefined; longPress = undefined; swallow(e); return; }
    const target = e.altKey && targetOf(e);
    if (target) { swallow(e); void open(target).catch(() => undefined); }
  },
  mousemove(e: MouseEvent) {
    lastPoint = [e.clientX, e.clientY];
    hover(e.altKey ? targetOf(e) : undefined);
  },
  keydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && shownFor) { swallow(e); close(); }
    else if (e.key === 'Alt' && lastPoint) hover(document.elementFromPoint(...lastPoint) ?? undefined);
  },
  keyup(e: KeyboardEvent) { if (e.key === 'Alt') hover(undefined); },
  blur() { hover(undefined); },
  touchstart(e: TouchEvent) {
    if (longPress) clearTimeout(longPress.timer);
    longPress = undefined;
    const t = e.touches[0], target = targetOf(e);
    if (e.touches.length !== 1 || !t || !target) return;
    const press = { x: t.clientX, y: t.clientY, fired: false, timer: 0 };
    press.timer = apply(nativeSetTimeout, window, [() => { press.fired = true; void open(target).catch(() => undefined); }, LONG_PRESS]);
    longPress = press;
  },
  touchmove(e: TouchEvent) {
    const t = e.touches[0];
    if (longPress && !longPress.fired && t && Math.hypot(t.clientX - longPress.x, t.clientY - longPress.y) > 10) { clearTimeout(longPress.timer); longPress = undefined; }
  },
  touchend(e: TouchEvent) {
    if (!longPress) return;
    clearTimeout(longPress.timer);
    if (longPress.fired) swallow(e);
    longPress = undefined;
  },
  contextmenu(e: Event) { if (longPress?.fired) swallow(e); },
};
handlers.touchcancel = handlers.touchmove!;

const guarded = Object.fromEntries(Object.entries(handlers).map(([type, handle]) => [type, (e: Event) => {
  if (isOurs(e)) {
    if (e.type === 'keydown') quietly(() => ((e as KeyboardEvent).key === 'Escape' ? handle(e) : onRowKeys(e as KeyboardEvent)));
    return;
  }
  quietly(() => handle(e));
}]));

export function installPanel(): void {
  ignoreEvents(isOurs);
  for (const [type, handle] of Object.entries(guarded))
    apply(nativeAddEventListener, window, [type, handle, { capture: true, passive: !/^(?:touchend|click|contextmenu|pointer|mouse|key)/.test(type) }]);
}

export function uninstallPanel(): void {
  close();
  for (const [type, handle] of Object.entries(guarded)) apply(nativeRemoveEventListener, window, [type, handle, { capture: true }]);
  host?.remove();
  host = undefined;
}

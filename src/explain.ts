import { labelOf, type Context, type Req } from './context';
import { branchPath, leafPath, LIMITS, pathShape, store, type Branch, type Leaf } from './leaves';
import { collectPageData } from './pagedata';
import { localLeaves, typedInto } from './local';
import { rememberUnparsed } from './network';
import { contentOf, firstOwnFrame, resolveStack } from './frames';
import { writtenNear } from './sourcemaps';
import { reactComponent } from './react';
import { svelteComponent } from './svelte';
import { vueComponent } from './vue';
import { isSecretKey, MASK, maskRaw, maskText, maskUrl } from './redact';
import { pathText, rawText } from './rows';
import { attributeWrite, writeOf, type Attribute, type Write } from './sinks';
import type { Confidence, Explanation, Frame, RequestRecord, Source, Trigger } from './types';
import { createMatcher, findWhole, normalise, type Match } from './values';

const FRAMEWORK = /react-dom|\bvue\b|runtime-(?:dom|core)|svelte/i;
const NOT_SHOWN = /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;

let startedLate = false;
export const setStartedLate = (late: boolean): void => { startedLate = late; };

// ---- what is being asked about ------------------------------------------------

function textNodes(root: Element, limit = 400, blank = false): Text[] {
  const found: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) =>
    n.nodeType === Node.ELEMENT_NODE ? (NOT_SHOWN.test((n as Element).tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP)
      : blank || /\S/.test((n as Text).data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP);
  while (found.length < limit && walker.nextNode()) found.push(walker.currentNode as Text);
  return found;
}
/** Joined exactly as they sit in the page, so `$` `19` `.99` in three elements read as one price. */
const shownText = (el: Element, between = ''): string => normalise(textNodes(el, 800, true).map((t) => t.data).join(between));

interface Subject { el: Element; text: string; attribute?: Attribute; texts: Text[]; notes: string[] }

const PRICE_PIECE = /^[\p{Sc}\p{Nd}\s.,'’%٫٬+\-−]+$/u;

function subjectOf(target: Element): Subject {
  const make = (el: Element, text: string, attribute?: Attribute, notes: string[] = []): Subject =>
    ({ el, text: normalise(text), attribute, texts: attribute ? [] : textNodes(el), notes });

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if ((target as HTMLInputElement).type === 'password') return make(target, '••••••', 'value', ['This is a password field, so its content is not looked at.']);
    if (!/^(?:checkbox|radio|file)$/.test(target.type)) return target.value ? make(target, target.value, 'value') : make(target, target.placeholder, 'placeholder');
  }
  if (target instanceof HTMLSelectElement) return make(target, target.selectedOptions[0]?.text ?? '', 'value');

  const text = shownText(target);
  if (text) {
    // A price is often split over several elements. One piece alone would match the wrong number.
    if (text.length <= 12 && PRICE_PIECE.test(text)) {
      let whole: Element | undefined;
      for (let p = target.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
        const around = shownText(p);
        // The buttons of a counter are next to its number, not part of it.
        if (around.length > 24 || !PRICE_PIECE.test(around) || Array.from(p.querySelectorAll('button,a,input,select')).some((e) => !e.contains(target))) break;
        if (around.length > text.length && !around.includes(' ')) whole = p;
      }
      if (whole) {
        const all = shownText(whole);
        return make(whole, all, undefined, [`“${text}” is one piece of “${all}”, so the whole of it was traced.`]);
      }
    }
    return make(target, text);
  }
  const media = target.matches('img,video,audio,iframe,source') ? target : target.querySelector('img');
  if (media) {
    const m = media as HTMLImageElement;
    return make(m, m.currentSrc || m.src || m.getAttribute('src') || '', m.srcset && attributeWrite(m, 'srcset') ? 'srcset' : 'src');
  }
  for (const name of ['aria-label', 'title', 'alt', 'placeholder', 'href'] as const) {
    const value = target.getAttribute(name);
    if (value) return make(target, value, name, [`This element has no text, so its ${name} was traced.`]);
  }
  return make(target, '', 'class', ['This element shows no text or image.']);
}

// ---- finding the source -------------------------------------------------------

export interface Candidate { leaf: Leaf; match: Match; path: string }

const reqOf = (c: Candidate): Req | undefined => (c.leaf.branch.origin.kind === 'response' ? c.leaf.branch.origin.req : undefined);
const endpoint = (c: Candidate): string => {
  const o = c.leaf.branch.origin;
  switch (o.kind) {
    case 'response': return `${o.req.method} ${o.req.url.replace(/[?#].*$/, '')}`;
    case 'storage': return `${o.area} ${o.key}`;
    case 'input': return `input ${o.label}`;
    case 'html': return `html ${o.from}`;
  }
};
const recency = (c: Candidate): number => reqOf(c)?.id ?? 0;

/** Evidence that a value was used by a write: the write happened while its response, storage read or input event was being handled. */
function causedBy(write: Write | undefined, c: Candidate): boolean {
  if (!write) return false;
  const o = c.leaf.branch.origin;
  if (o.kind === 'response') return write.context.requests.includes(o.req);
  return (o.kind === 'storage' || o.kind === 'input') && o.context === write.context;
}

function findCandidates(text: string, leaves: Iterable<Leaf>): Candidate[] {
  const matcher = createMatcher(text, pageLocales());
  const found: Candidate[] = [];
  for (const leaf of leaves) {
    const match = matcher(leaf.value) ?? matchTextBody(text, leaf);
    if (!match || (leaf.count && match.transform)) continue;
    found.push({
      leaf, path: leafPath(leaf),
      match: leaf.count ? { ...match, transform: 'number of items', tier: 1 } : match,
    });
  }
  return found;
}

/** A response that is plain text or HTML has no fields. The shown text can still be a part of it. */
function matchTextBody(text: string, leaf: Leaf): Match | null {
  if (leaf.key !== undefined || typeof leaf.value !== 'string' || text.length < 4 || leaf.value.length <= text.length) return null;
  return findWhole(normalise(leaf.value), text) >= 0
    ? { transform: 'part of a text response', start: 0, end: text.length, tier: 1, weak: false } : null;
}

function pageLocales(): string[] {
  const lang = document.documentElement.lang;
  return [...new Set([...(lang ? [lang] : []), ...navigator.languages, 'en-US', 'en-GB'])].slice(0, 5);
}

/**
 * How many other fields of the same record appear near the element. The nearest ancestor where
 * any record scores decides, so one row of a list is not confused with the next. The body is not
 * a container: something on the page is near everything on the page. A common value also has to
 * belong to the nearest data there is, so the search for it stops at the first text from another record,
 * and only the texts that were written together with this one count.
 */
function neighbours(el: Element, candidates: Candidate[], write?: Write): Map<Candidate, number> {
  const own = shownText(el);
  const common = candidates.every((c) => c.match.weak);
  const rest = common ? store.entries.slice(-20).flatMap((e) => e.leaves.slice(0, 1000)) : [];
  for (let a = el.parentElement, i = 0; a && a !== document.body && i < 8; a = a.parentElement, i++) {
    const text = shownText(a);
    if (text.length > 4000) break;
    const together = common && write ? textNodes(a, 800).filter((t) => writeOf(t)?.context === write.context).map((t) => t.data).join(' ') : undefined;
    const media = together !== undefined ? '' : [...(a.matches('a[href]') ? [a] : []), ...a.querySelectorAll('img[src],a[href],[alt]')].slice(0, 40)
      .map((m) => `${m.getAttribute('src') ?? ''} ${m.getAttribute('href') ?? ''} ${m.getAttribute('alt') ?? ''}`).join(' ');
    // Both ways: "Thursday" and "23" are two words to a reader, and "$" "19" ".99" is one price.
    const around = (together !== undefined ? [together] : [text, ...(a.childElementCount ? [shownText(a, ' ')] : [])]).map((t) => (own ? t.replace(own, ' ') : t));
    const matcher = createMatcher(`${around.join(' ')} ${media}`, pageLocales());
    const nearIn = new Map<Branch, Set<unknown>>();
    /** The values of a record that are shown in here. */
    const near = (branch: Branch): Set<unknown> => {
      let values = nearIn.get(branch);
      if (!values) nearIn.set(branch, values = new Set([...branch.leaves, ...branch.branches.flatMap((b) => (b.array ? [] : b.leaves))]
        .filter((l) => matcher(l.value)?.weak === false).map((l) => l.value)));
      return values;
    };
    const topTwo = new Map<Branch, [Branch, Branch | undefined]>();
    /** The item of the same list with the most values in here, apart from this one. */
    const rival = (item: Branch): Branch | undefined => {
      const list = item.parent!;
      let two = topTwo.get(list);
      if (!two) {
        const [first, second] = [...list.branches].sort((x, y) => near(y).size - near(x).size);
        topTwo.set(list, two = [first!, second]);
      }
      return two[0] === item ? two[1] : two[0];
    };
    const scores = new Map<Candidate, number>();
    let best = 0;
    for (const c of candidates) {
      const { value } = c.leaf;
      // The length of a list says something about the record that holds the list, not about its items.
      const branch = (c.leaf.count && c.leaf.branch.parent) || c.leaf.branch;
      const own = near(branch), other = branch.parent?.array ? rival(branch) : undefined;
      let score = own.size - (own.has(value) ? 1 : 0);
      // When another item of the list is shown in here nearly as fully, this is the whole list and not a row of it.
      if (other && [...near(other)].filter((v) => !own.has(v)).length * 2 >= score) score = 0;
      scores.set(c, score);
      best = Math.max(best, score);
    }
    if (best > 0) return scores;
    if (rest.some((l) => !l.count && matcher(l.value)?.weak === false)) break;
  }
  return new Map();
}

const words = (name: string): string[] =>
  name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);

/** True when the element is named after the field: `#price` for `$.price`, or "3 left" for `$.left`. */
function namedAfter(el: Element, c: Candidate, text: string): boolean {
  const o = c.leaf.branch.origin;
  const root = o.kind === 'storage' ? o.key : o.kind === 'input' ? o.label : '';
  const field = words(String((c.leaf.count ? c.leaf.branch.key : c.leaf.key) ?? root));
  const parent = el.parentElement;
  const names = new Set(words([el.id, el.getAttribute('class'), el.getAttribute('name'), el.getAttribute('aria-label'),
    ...Array.from(el.attributes).filter((a) => a.name.startsWith('data-')).map((a) => `${a.name} ${a.value}`),
    parent?.id, parent?.getAttribute('class'), text].join(' ')));
  return field.some((w) => names.has(w));
}

interface Choice { chosen?: Candidate; confidence: Confidence; alternatives: Candidate[]; notes: string[]; near: Candidate[] }

function choose(subject: Subject, candidates: Candidate[], writeFor: (c: Candidate) => Write | undefined): Choice {
  const none = (alternatives: Candidate[] = [], notes: string[] = [], near: Candidate[] = []): Choice =>
    ({ confidence: 'likely', alternatives, notes, near });
  if (!candidates.length) return none();

  // The value that covers most of the text is the one being asked about.
  const size = (c: Candidate) => (c.match.weak ? 0 : 1000) + c.match.end - c.match.start;
  const top = candidates.reduce((a, b) => (size(b) > size(a) ? b : a));
  const group = newestOfEach(candidates.filter((c) => c.match.start === top.match.start && c.match.end === top.match.end));

  const caused = group.filter((c) => causedBy(writeFor(c), c));
  let pool = caused.length ? caused : group;
  const scores = pool.length > 1 || (!caused.length && pool[0]!.match.weak) ? neighbours(subject.el, pool, caused.length ? undefined : writeFor(pool[0]!)) : new Map<Candidate, number>();

  // Values such as 0 and 1 are everywhere. Without a causal link they need another field of the same record nearby,
  // and 0.6 is not taken for a 1 at all.
  if (!caused.length) {
    const supported = pool.filter((c) => !c.match.weak || (scores.get(c) && (c.match.tier === 0 || c.leaf.count)));
    if (!supported.length) {
      const n = pool.length;
      return none([], [`“${subject.text}” is too common a value to trace by matching: ${n === 1 ? 'one recorded field holds it, and nothing links that' : `${n} recorded fields hold it, and nothing links any of them`} to this element.`], pool);
    }
    pool = supported;
  }
  let byRow = false;
  if (pool.length > 1) {
    const best = Math.max(0, ...pool.map((c) => scores.get(c) ?? 0));
    if (best > 0) {
      const winners = pool.filter((c) => scores.get(c) === best);
      const shapes = new Set(pool.map((c) => endpoint(c) + pathShape(c.path)));
      byRow = winners.length === 1 && shapes.size === 1;
      pool = winners;
    }
  }
  const common = pool.every((c) => c.match.weak);
  // The newest answer is the best guess, unless the write happened while more than one was being handled.
  if (pool.length > 1 && !caused.length) {
    const newest = Math.max(...pool.map(recency));
    pool = pool.filter((c) => recency(c) === newest);
  }
  // A direct copy beats a rounded number or a counted list, but two direct copies in one response stay a tie.
  // A 4 is too common for that: "4 items" is as likely to be a counted list as a field that holds 4.
  if (pool.length > 1 && pool.some((c) => c.match.tier === 0)) pool = pool.filter((c) => c.match.tier === 0 || (common && c.leaf.count));
  if (pool.length > 1) return none(pool);

  const chosen = pool[0]!;
  const named = namedAfter(subject.el, chosen, subject.text);
  const rivals = group.filter((c) => c !== chosen && !(named && !namedAfter(subject.el, c, subject.text)) && !(byRow && endpoint(c) + pathShape(c.path) === endpoint(chosen) + pathShape(chosen.path)));
  const sure = caused.includes(chosen) && rivals.length === 0 && (!(chosen.match.weak || chosen.match.short) || named);
  const notes = rivals.length ? [`The same value also appears in ${rivals.length === 1 ? 'one other recorded field' : `${rivals.length} other recorded fields`}.`] : [];
  return { chosen, confidence: sure ? 'confirmed' : 'likely', alternatives: [], notes, near: [] };
}

/** Other values from the same place that the rest of the text shows, for a text such as "Ada Marsh". */
function alsoShown(chosen: Candidate, candidates: Candidate[]): string[] {
  const taken = [chosen], origin = chosen.leaf.branch.origin;
  for (const c of candidates) {
    if (c.leaf.branch.origin === origin && !c.match.weak && taken.every((t) => c.match.end <= t.match.start || c.match.start >= t.match.end)) taken.push(c);
  }
  return taken.slice(1, 4).map((c) => `${pathText(c.path)}: ${rawText(maskRaw(c.path, c.leaf.value))}`);
}

/** The same field of the same address fetched twice is one source. Keep the newest. */
function newestOfEach(candidates: Candidate[]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const c of candidates) byKey.set(`${endpoint(c)} ${c.path}`, c);
  return [...byKey.values()];
}

/** For an element with many values in it: the part of a response that holds most of them. */
function containerSource(subject: Subject): { req: Req; branch: Branch; found: number; total: number } | undefined {
  const texts = subject.texts.slice(0, 60);
  const byReq = new Map<Req, Leaf[]>();
  const leaves = store.entries.filter((e) => e.origin.kind === 'response').flatMap((e) => e.leaves);
  for (const t of texts) {
    const matcher = createMatcher(t.data, pageLocales());
    const seen = new Set<Req>();
    for (const leaf of leaves) {
      const req = (leaf.branch.origin as { req: Req }).req;
      if (leaf.count || seen.has(req) || matcher(leaf.value)?.weak !== false) continue;
      seen.add(req);
      byReq.set(req, [...(byReq.get(req) ?? []), leaf]);
    }
  }
  const [req, found] = [...byReq].sort((a, b) => b[1].length - a[1].length || b[0].id - a[0].id)[0] ?? [];
  if (!req || !found || found.length < 2) return undefined;
  const lineage = (b: Branch): Branch[] => (b.parent ? [...lineage(b.parent), b] : [b]);
  let common = lineage(found[0]!.branch);
  for (const leaf of found) {
    const l = lineage(leaf.branch);
    common = common.filter((b, i) => b === l[i]);
  }
  return { req, branch: common[common.length - 1]!, found: found.length, total: texts.length };
}

// ---- building the answer --------------------------------------------------------

const publicTrigger = (t: Trigger): Trigger =>
  t.kind === 'event' ? { kind: 'event', type: t.type, label: maskText(t.label) } : t.kind === 'timer' ? { kind: 'timer', label: t.label } : { kind: t.kind };

function chainOf(req: Req | undefined): Req[] {
  const chain: Req[] = [];
  for (let r = req; r && chain.length < 10; r = r.parent) {
    // A poll that schedules itself is one repeated request, not a chain of causes.
    if (!chain.some((c) => c.url === r!.url && c.method === r!.method)) chain.push(r);
  }
  return chain;
}

async function publicRequest(req: Req): Promise<RequestRecord> {
  return {
    id: req.id, method: req.method, url: maskUrl(req.url), ...(req.status ? { status: req.status } : {}), at: Math.round(req.at),
    trigger: publicTrigger(req.context.trigger), ...(req.parent ? { parent: req.parent.id } : {}),
    frames: (await resolveStack(req.stack)).frames.slice(0, 12),
  };
}

function publicSource(c: Candidate): Source {
  const o = c.leaf.branch.origin;
  const raw = maskRaw(c.path, c.match.transform === 'part of a text response' ? undefined : c.leaf.value);
  const transform = c.match.transform ? { transform: c.match.transform } : {};
  switch (o.kind) {
    case 'response': return { kind: 'response', request: o.req.id, path: c.path, raw, ...transform };
    case 'storage': return { kind: 'storage', area: o.area, key: o.key };
    case 'input': return { kind: 'input', label: o.label };
    case 'html': return { kind: 'html', path: c.path, raw, ...transform, from: o.from };
  }
}

/** What the panel needs beyond the public answer: the data around the chosen field. */
export const branchOf = new WeakMap<Explanation, { branch: Branch; leaf?: Leaf }>();

const rootTrigger = (chain: Req[]): Trigger | undefined => chain[chain.length - 1]?.context.trigger;
const meansSomething = (c: Context | undefined): boolean => c?.trigger.kind === 'event' || c?.trigger.kind === 'timer';

export async function explainElement(target: Element): Promise<Explanation> {
  rememberUnparsed();
  const subject = subjectOf(target);
  const typing = subject.attribute === 'value' && typedInto(subject.el);
  if (typing && !subject.notes.length) {
    return {
      text: maskText(subject.text), selector: selectorFor(target), verdict: 'traced',
      source: { value: { kind: 'input', label: labelOf(subject.el) }, confidence: 'confirmed' },
      alternatives: [], requests: [], trigger: publicTrigger(typing.trigger), notes: [],
    };
  }
  const notes = [...subject.notes];
  const writes = subject.attribute
    ? [attributeWrite(subject.el, subject.attribute) ?? (subject.attribute === 'value' ? undefined : writeOf(subject.el))]
    : subject.texts.length ? subject.texts.map(writeOf) : [writeOf(subject.el)];
  const newest = writes.reduce((a, b) => (!a || (b && b.context !== a.context) ? b ?? a : a), undefined);

  /** The write behind the piece of text that shows this value. */
  const writeFor = (c?: Candidate): Write | undefined => {
    if (!c || subject.attribute || writes.length === 1) return newest;
    const i = subject.texts.findIndex((t) => createMatcher(t.data, pageLocales())(c.leaf.value));
    return i < 0 ? newest : writes[i];
  };
  const fromHtml = writes.every((w) => !w || w.fromHtml);

  const recorded = store.entries.flatMap((e) => e.leaves);
  const pool = fromHtml && !(startedLate && !newest) ? collectPageData() : [...recorded, ...localLeaves(), ...collectPageData()];
  const candidates = subject.text && subject.attribute !== 'class' ? findCandidates(subject.text, pool)
    .filter((c) => (c.leaf.branch.origin.order ?? 0) <= (writeFor(c)?.order ?? Infinity)) : [];
  let choice = choose(subject, candidates, writeFor);
  const write = writeFor(choice.chosen);
  const written = write && (await resolveStack(write.stack));
  const component = reactComponent(subject.el) ?? vueComponent(subject.el) ?? svelteComponent(subject.el);
  // When a framework did the writing, the frames below it only show who started it, such as the line that mounts the app.
  const byFramework = !!component && !!written?.frames[0]?.library && FRAMEWORK.test(written.frames[0].file);
  const own = byFramework ? component.stack && (await resolveStack(component.stack)) : written;
  const frame = component?.place ?? (own && firstOwnFrame(own.frames));
  const writer = frame ?? own?.frames[0];

  let source: Explanation['source'];
  let req = choice.chosen && reqOf(choice.chosen);
  let branch: { branch: Branch; leaf?: Leaf } | undefined;

  const covered = choice.chosen ? (choice.chosen.match.end - choice.chosen.match.start) / subject.text.length : 0;
  const pieces = new Set(subject.texts.map((t) => t.parentElement)).size;
  const container = !fromHtml && pieces > 1 && covered < 0.6 ? containerSource(subject) : undefined;
  if (container) {
    choice = { ...choice, chosen: undefined, alternatives: [], notes: [] };
    req = container.req;
    const path = branchPath(container.branch);
    source = { value: { kind: 'response', request: req.id, path, raw: undefined }, confidence: 'likely' };
    branch = { branch: container.branch };
    notes.push(`${container.found} of the ${container.total} texts in here match values under ${path}. Point at one of them for an exact answer.`);
  } else if (choice.chosen) {
    source = { value: publicSource(choice.chosen), confidence: choice.confidence };
    branch = { branch: choice.chosen.leaf.branch, leaf: choice.chosen.leaf };
  }
  // The code can contain the very text that a field also holds, such as "Saved".
  const literal = choice.chosen && !fromHtml ? [frame, ...(own?.frames ?? [])].find((f) => f && !f.library && writtenNear(contentOf.get(f) ?? '', f.line, subject.text, 12)) : undefined;
  let codeToo: Source | undefined;
  if (choice.chosen && literal) {
    const code: Source = { kind: 'code', frame: literal };
    if (covered < 1) source = { value: code, confidence: 'confirmed' };
    else {
      source = undefined;
      choice = { ...choice, alternatives: [choice.chosen], notes: [] };
      codeToo = code;
    }
    branch = undefined;
  } else if (choice.chosen) {
    const also = alsoShown(choice.chosen, candidates);
    if (also.length) notes.push(`Also in this text: ${also.join(', ')}.`);
  }
  notes.push(...choice.notes, ...(own?.notes ?? []));

  if (fromHtml) {
    if (!source) source = { value: { kind: 'html' }, confidence: startedLate ? 'likely' : 'confirmed' };
    if (startedLate && !write) notes.push('Because started after this page loaded, so anything written before that is missing.');
  } else if (!source && !choice.alternatives.length) {
    const broken = /(?:^|\W)(undefined|NaN|null|\[object Object\])(?:\W|$)/.exec(subject.text)?.[1];
    const handled = write?.context.requests[0];
    if (broken) {
      notes.push(`The text contains “${broken}”: the code used a value that wasn't there.`
        + (handled?.fields?.length ? ` The response being handled has these fields: ${handled.fields.map((f) => maskText(f)).join(', ')}.` : ''));
    } else if (frame) {
      const seen = writtenNear(contentOf.get(frame) ?? '', frame.line, subject.text);
      if (seen || !choice.near.length) source = { value: { kind: 'code', frame }, confidence: seen ? 'confirmed' : 'likely' };
      if (seen) notes.splice(0, notes.length, ...notes.filter((n) => !choice.notes.includes(n)));
      else if (!choice.near.length) notes.push(/\p{Nd}/u.test(subject.text) ? 'No recorded data matches this text. The code either contains it or worked it out.' : 'No recorded data matches this text, so it most likely comes from the code itself.');
    }
  }
  if (startedLate && !fromHtml && (!source || (source.value.kind === 'code' && source.confidence === 'likely')))
    notes.push('Because started after the page’s own scripts, so it missed what they did before that. Load it first for a full answer.');
  if (!source && store.dropped) notes.push(`${store.dropped} older responses were dropped to save memory. The answer may have been in one of them.`);
  req ??= choice.alternatives.length ? commonRequest(choice.alternatives) : write?.context.requests[0];

  const chain = chainOf(req);
  if (chain.some((r) => r.truncated) || (!source && store.entries.some((e) => e.truncated)))
    notes.push(`A response was too large to read in full (over ${LIMITS.bodyChars / 1_000_000} MB), so only its first part was searched.`);
  const trigger = fromHtml && !write ? ({ kind: 'load' } as const)
    : meansSomething(write?.context) ? write!.context.trigger : rootTrigger(chain) ?? write?.context.trigger ?? { kind: 'unknown' as const };

  // A secret field is hidden where the page shows it as well.
  const shown = candidates.filter((c) => isSecretKey(c.path) && typeof c.leaf.value === 'string' && !c.match.weak)
    .reduce((text, c) => text.replaceAll(subject.text.slice(c.match.start, c.match.end), MASK), subject.text);

  const explanation: Explanation = {
    text: maskText(shown), selector: selectorFor(target),
    verdict: source ? 'traced' : write || chain.length ? 'partial' : 'unknown',
    ...(write && !(fromHtml && !frame) ? { write: { ...(writer ? { frame: writer } : {}), ...(component?.name ? { component: component.name } : {}), confidence: 'confirmed' as const } } : {}),
    ...(source ? { source } : {}),
    alternatives: [...choice.alternatives.slice(0, 8).map(publicSource), ...(codeToo ? [codeToo] : [])],
    requests: await Promise.all(chain.map(publicRequest)),
    trigger: publicTrigger(trigger), notes: [...new Set(notes)],
  };
  if (branch) branchOf.set(explanation, branch);
  return explanation;
}

function commonRequest(candidates: Candidate[]): Req | undefined {
  const reqs = new Set(candidates.map(reqOf));
  return reqs.size === 1 ? [...reqs][0] : undefined;
}

/** A short selector that finds this element again. */
export function selectorFor(el: Element): string {
  const root = el.getRootNode() as Document | ShadowRoot;
  const unique = (s: string): boolean => { try { return root.querySelectorAll(s).length === 1; } catch { return false; } };
  const parts: string[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e.id && unique(`#${CSS.escape(e.id)}`)) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
    const tag = CSS.escape(e.localName);
    const twins = e.parentElement ? Array.from(e.parentElement.children).filter((c) => c.localName === e!.localName) : [];
    parts.unshift(twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(e) + 1})` : tag);
    if (unique(parts.join(' > '))) break;
  }
  return parts.join(' > ');
}

export type { Frame };

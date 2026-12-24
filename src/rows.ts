import type { Confidence, Explanation, Frame, RequestRecord, Source, Trigger } from './types';

/** One link of the chain, in the words the panel and the copied text share. */
export interface Row {
  kind: 'write' | 'source' | 'request' | 'trigger';
  label: string;
  main: string;
  detail: string;
  /** Missing when the link could not be made. */
  confidence?: Confidence;
  options?: string[];
  frames?: Frame[];
  /** The response this row is about. */
  request?: number;
}

const VERBS: Record<string, string> = {
  click: 'clicked', dblclick: 'double-clicked', auxclick: 'middle-clicked', contextmenu: 'right-clicked', submit: 'submitted',
  input: 'typed in', beforeinput: 'typed in', change: 'changed', keydown: 'pressed a key in', keyup: 'pressed a key in',
  pointerdown: 'pressed', mousedown: 'pressed', touchstart: 'touched', pointerup: 'let go of', mouseup: 'let go of', touchend: 'let go of',
  mouseover: 'moved over', mouseout: 'moved away from', focus: 'moved to', focusin: 'moved to', blur: 'left', focusout: 'left',
  wheel: 'scrolled over', scroll: 'scrolled', drop: 'dropped something on', paste: 'pasted into', select: 'selected text in',
};

export function triggerText(t: Trigger): string {
  switch (t.kind) {
    case 'load': return 'the page loaded';
    case 'timer': return `a timer fired ${t.label}`;
    case 'unknown': return 'I can’t see what started this.';
    case 'event':
      if (t.type === 'popstate') return 'you went back or forward';
      return VERBS[t.type] ? `you ${VERBS[t.type]} “${t.label}”` : `“${t.type}” happened on “${t.label}”`;
  }
}

export const fileName = (file: string): string => file.replace(/[?#].*$/, '').split(/[/\\]/).pop() || file;
export const placeText = (f: Frame): string => `${fileName(f.file)}:${f.line}`;
/** True for a name or an address, which reads better in a code font than words do. */
export const isCode = (main: string): boolean => /\(\)$|^<|^\/|^(?:[A-Z]+ )?[\w.-]+[.:][\w.:-]+\//.test(main) || main.endsWith('Storage');
const isNamed = (f: Frame): boolean => !/^[(<]anonymous[)>]$/.test(f.fn);
export const callText = (f: Frame): string => (!isNamed(f) ? 'an unnamed function' : `${f.fn}()`);

export function addressText(r: RequestRecord, origin: string): string {
  const address = r.url.startsWith(`${origin}/`) ? r.url.slice(origin.length) : r.url.replace(/^https?:\/\//, '');
  return (r.method === 'GET' ? '' : `${r.method} `) + address;
}

export function rawText(raw: unknown): string {
  const text = typeof raw === 'string' ? JSON.stringify(raw) : String(raw);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}
/** `$.items[1].price` without the root sign, which only means "the whole response". */
export const pathText = (path: string): string => path.replace(/^\$\.?/, '') || 'the whole response';

const fieldText = (path: string, raw: unknown, transform?: string): string =>
  pathText(path) + (raw === undefined ? '' : `: ${rawText(raw)}`) + (transform ? `, ${transform}` : '');

export function sourceText(s: Source, requests: RequestRecord[], origin: string): [main: string, detail: string] {
  switch (s.kind) {
    case 'response': {
      const r = requests.find((q) => q.id === s.request);
      return [r ? addressText(r, origin) : 'a response', fieldText(s.path, s.raw, s.transform)];
    }
    case 'html': return s.path === undefined ? ['this page’s HTML', '']
      : ['data sent inside this page’s HTML', `${fieldText(s.path, s.raw, s.transform)}, in ${s.from}`];
    case 'code': return ['the code itself', placeText(s.frame)];
    case 'input': return ['what you typed', `in “${s.label}”`];
    case 'storage': return [`${s.area}Storage`, `key “${s.key}”`];
  }
}

/** Most apps fetch through a small helper. The function that called it says more than the helper does. */
export function callerOf(frames: Frame[]): Frame | undefined {
  const [first, next] = frames.filter((f) => !f.library);
  return next && isNamed(next) && next.fn !== first!.fn ? next : undefined;
}

/** The names inside a library mean nothing to the person who uses it. Its file does. */
const writerText = (f: Frame): string => (f.library ? 'a library' : callText(f));

const sameTrigger = (a: Trigger, b: Trigger): boolean => JSON.stringify(a) === JSON.stringify(b);

export function rowsOf(e: Explanation, origin: string): Row[] {
  const rows: Row[] = [];
  if (e.write) {
    const { frame, component } = e.write;
    rows.push({
      kind: 'write', label: 'written by', confidence: e.write.confidence,
      main: component ? `<${component}>` : frame ? writerText(frame) : 'code I can’t name',
      detail: frame ? placeText(frame) : '', ...(frame ? { frames: [frame] } : {}),
    });
  }

  // A link that was only found through a likely one can't be more certain than it.
  let confidence: Confidence = 'confirmed';
  if (e.source) {
    confidence = e.source.confidence;
    const [main, detail] = sourceText(e.source.value, e.requests, origin);
    rows.push({ kind: 'source', label: 'value came from', main, detail, confidence, ...(e.source.value.kind === 'response' ? { request: e.source.value.request } : {}) });
  } else if (e.alternatives.length) {
    confidence = 'likely';
    rows.push({
      kind: 'source', label: 'value came from', main: 'It could be any of these, and nothing tells them apart:', detail: '',
      options: e.alternatives.map((a) => sourceText(a, e.requests, origin).join('  ')),
    });
  } else rows.push({ kind: 'source', label: 'value came from', main: 'I can’t see where this value came from.', detail: '' });

  e.requests.forEach((r, i) => {
    if (i > 0 || e.source?.value.kind !== 'response')
      rows.push({ kind: 'request', label: i > 0 ? 'after the answer from' : e.alternatives.length ? 'all of them from' : 'written while handling', main: addressText(r, origin), detail: '', confidence, request: r.id });
    const own = r.frames.find((f) => !f.library) ?? r.frames[0], caller = callerOf(r.frames);
    rows.push({
      kind: 'request', label: 'requested by', main: own ? writerText(own) : 'code I can’t name', detail: own ? placeText(own) + (caller ? `, called by ${callText(caller)} at ${placeText(caller)}` : '') : '',
      confidence, frames: r.frames,
    });
  });

  const root = e.requests[e.requests.length - 1]?.trigger;
  const earlier = root && root.kind !== 'unknown' && !sameTrigger(root, e.trigger);
  rows.push({
    kind: 'trigger', label: 'started when', main: triggerText(e.trigger),
    detail: earlier ? `The data was requested earlier, when ${triggerText(root)}.` : '',
    ...(e.trigger.kind === 'unknown' ? {} : { confidence: earlier ? 'confirmed' : confidence }),
  });
  return rows;
}

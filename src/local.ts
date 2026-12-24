import { context, labelOf, taskContext, type Context } from './context';
import { collect, type Collected, type Origin } from './leaves';
import { apply, nativeAddEventListener, nativeJSONParse, nativeRemoveEventListener, quietly } from './natives';
import { patchMethod } from './patch';
import { forgetAttribute } from './sinks';

/** Values that never crossed the network: storage reads and text a person typed. */
const entries: { of: unknown; text: string; data: Collected }[] = [];
const LIMIT = 200;

const typed = new WeakMap<Element, { value: string; context: Context }>();

function add(of: unknown, text: string, origin: Origin): void {
  if (origin.kind === 'input') {
    const last = entries.findLastIndex((e) => e.of === of);
    // Leaving a field sends "change" with the text that is known already.
    if (entries[last]?.text === text) return;
    if (last >= 0 && text.startsWith(entries[last]!.text)) entries.splice(last, 1);
  } else {
    // The first and the newest read of the same text are kept, so that a value written in between stays explained.
    const same = entries.filter((e) => e.of === of && e.text === text);
    if (same.length > 1) entries.splice(entries.indexOf(same[1]!), 1);
  }
  const parsed = /^\s*[[{"]/.test(text) && origin.kind === 'storage' ? quietly(() => nativeJSONParse(text)) ?? text : text;
  entries.push({ of, text, data: collect(origin, parsed, 200_000, 2_000) });
  if (entries.length > LIMIT) entries.shift();
}

export const localLeaves = () => entries.flatMap((e) => e.data.leaves);

/** What a person typed into a field, if the field still holds it. */
export const typedInto = (el: Element): Context | undefined => {
  const t = typed.get(el);
  return t && t.value === (el as HTMLInputElement).value ? t.context : undefined;
};

const onInput = (event: Event): void => {
  quietly(() => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
    forgetAttribute(el, 'value');
    if (el.type === 'password' || /^(?:checkbox|radio|file)$/.test(el.type)) return;
    typed.set(el, { value: el.value, context: context() });
    const text = el instanceof HTMLSelectElement ? el.selectedOptions[0]?.text ?? '' : el.value;
    add(el, text, { kind: 'input', label: labelOf(el), context: context() });
  });
};

export function installLocal(): void {
  patchMethod(window.Storage?.prototype, 'getItem', (original) => function (this: Storage, ...args) {
    const value = apply(original, this, args);
    if (typeof value === 'string' && typeof args[0] === 'string') quietly(() => {
      const area = this === window.localStorage ? 'local' : 'session';
      add(`${area} ${args[0]}`, value, { kind: 'storage', area, key: args[0], context: taskContext() });
    });
    return value;
  });
  for (const type of ['input', 'change']) apply(nativeAddEventListener, window, [type, onInput, { capture: true, passive: true }]);
}

export function uninstallLocal(): void {
  for (const type of ['input', 'change']) apply(nativeRemoveEventListener, window, [type, onInput, { capture: true }]);
  entries.length = 0;
}

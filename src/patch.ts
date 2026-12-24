import { apply, defineProperty, getDescriptor } from './natives';

export type AnyFunction = (this: any, ...args: any[]) => any;
interface Patch { target: object; key: PropertyKey; before: PropertyDescriptor; after: PropertyDescriptor }

const patches: Patch[] = [];
/** Wrapper to original, used to answer `toString` the way the original would. */
const originals = new WeakMap<Function, Function>();
let active = false;

export const isActive = (): boolean => active;

/** Gives a wrapper the outward shape of the function it replaces: name, length, no `prototype`, native source text. */
function disguise(wrapper: Function, original: Function): Function {
  for (const key of ['length', 'name'] as const) {
    const d = getDescriptor(original, key);
    if (d) defineProperty(wrapper, key, d);
  }
  originals.set(wrapper, original);
  return wrapper;
}

/**
 * Builds a replacement body. `self` is the function the page will call, which is
 * the point below which a captured stack belongs to the page.
 */
export type Make = (original: AnyFunction, self: Function) => AnyFunction;

/** The replacement is a method, because methods, like native functions, can't be called with `new` and have no `prototype`. */
function wrap(original: AnyFunction, make: Make): Function {
  const wrapper = {
    method(this: unknown, ...args: unknown[]) {
      return active ? apply(body, this, args) : apply(original, this, args);
    },
  }.method;
  const body = make(original, wrapper);
  return disguise(wrapper, original);
}

function install(target: object, key: PropertyKey, after: PropertyDescriptor, before: PropertyDescriptor): void {
  defineProperty(target, key, after);
  patches.push({ target, key, before, after });
}

export function patchMethod(target: object | undefined, key: PropertyKey, make: Make): void {
  const before = target && getDescriptor(target, key);
  if (!target || !before || typeof before.value !== 'function' || !before.configurable) return;
  install(target, key, { ...before, value: wrap(before.value, make) }, before);
}

export function patchAccessor(
  target: object | undefined, key: PropertyKey,
  make: { get?: Make; set?: Make },
): void {
  const before = target && getDescriptor(target, key);
  if (!target || !before?.configurable || (!before.get && !before.set)) return;
  const after = { ...before };
  if (make.get && before.get) after.get = wrap(before.get, make.get) as () => unknown;
  if (make.set && before.set) after.set = wrap(before.set, make.set) as (v: unknown) => void;
  install(target, key, after, before);
}

export function activate(): void {
  active = true;
  patchMethod(Function.prototype, 'toString', (original) => function () {
    return apply(original, originals.get(this) ?? this, []);
  });
}

/**
 * Puts every original back. If the page has wrapped one of our wrappers since, removing ours
 * would remove the page's too, so that one stays in place and simply passes calls through.
 */
export function deactivate(): void {
  active = false;
  for (const { target, key, before, after } of patches.splice(0).reverse()) {
    const current = getDescriptor(target, key);
    if (current && current.value === after.value && current.get === after.get && current.set === after.set)
      defineProperty(target, key, before);
  }
}

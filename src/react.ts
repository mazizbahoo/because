import { quietly } from './natives';
import type { Frame } from './types';

export interface Component {
  name?: string;
  /** Where the element was written in the component, when the framework keeps that. Only development builds do. */
  stack?: { stack?: string };
  place?: Frame;
}

type Fiber = { type?: unknown; return?: Fiber; _debugOwner?: Fiber | { name?: string }; _debugStack?: { stack?: string } };

const nameOf = (type: unknown): string | undefined => {
  if (typeof type === 'function') return (type as { displayName?: string }).displayName || type.name || undefined;
  if (typeof type !== 'object' || !type) return undefined;
  const t = type as { displayName?: string; render?: unknown; type?: unknown };
  return t.displayName || nameOf(t.render) || nameOf(t.type);
};

/** Production builds shorten names to a letter or two, and a wrong name is worse than none. */
export const readable = (name: string | undefined): string | undefined => (name && name.length > 2 ? name : undefined);

export function reactComponent(el: Element): Component | undefined {
  return quietly(() => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const key = Object.keys(e).find((k) => k.startsWith('__reactFiber$'));
      if (!key) continue;
      const host = (e as unknown as Record<string, Fiber>)[key]!;
      let name: string | undefined;
      const owner = host._debugOwner;
      if (owner) name = 'type' in owner ? nameOf(owner.type) : (owner as { name?: string }).name;
      for (let f = host.return; f && !name; f = f.return) name = nameOf(f.type);
      return { name: readable(name), stack: host._debugStack };
    }
    return undefined;
  });
}

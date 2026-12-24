import { quietly } from './natives';
import { readable, type Component } from './react';

interface Instance { type?: { name?: string; __name?: string; __file?: string }; subTree?: VNode; parent?: Instance }
interface VNode { el?: Node; component?: Instance; children?: unknown; suspense?: { activeBranch?: VNode } }

const nameOf = (i: Instance | undefined): string | undefined =>
  i?.type && (i.type.name || i.type.__name || /([^/\\]+)\.vue$/.exec(i.type.__file ?? '')?.[1]);

/** Finds the innermost component whose own template made `el`. Used for production builds, which don't mark elements. */
function search(node: VNode | undefined, el: Element, owner: Instance | undefined, budget: { left: number }): Instance | undefined {
  if (!node || budget.left-- < 0) return undefined;
  if (node.component) return search(node.component.subTree, el, node.component, budget);
  if (node.suspense) return search(node.suspense.activeBranch, el, owner, budget);
  if (node.el === el) return owner;
  if (node.el instanceof Element && !node.el.contains(el)) return undefined;
  for (const child of Array.isArray(node.children) ? node.children : []) {
    const found = typeof child === 'object' ? search(child as VNode, el, owner, budget) : undefined;
    if (found) return found;
  }
  // Plain markup inside an element carries no node of its own.
  return node.el instanceof Element && node.el.contains(el) ? owner : undefined;
}

export function vueComponent(el: Element): Component | undefined {
  return quietly(() => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const marked = (e as { __vueParentComponent?: Instance }).__vueParentComponent;
      if (marked) return { name: readable(nameOf(marked)) };
      const root = (e as { _vnode?: VNode })._vnode;
      if (root) return { name: readable(nameOf(search(root, el, undefined, { left: 20_000 }))) };
    }
    return undefined;
  });
}

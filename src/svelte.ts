import { quietly } from './natives';
import type { Component } from './react';

/** Development builds of Svelte 5 mark every element with its place in the component file. */
export function svelteComponent(el: Element): Component | undefined {
  return quietly(() => {
    const loc = (el as { __svelte_meta?: { loc?: { file: string; line: number; column: number } } }).__svelte_meta?.loc;
    if (!loc) return undefined;
    const name = /([^/\\]+)\.svelte$/.exec(loc.file)?.[1];
    return { name, place: { fn: name ?? '(anonymous)', file: loc.file, line: loc.line, col: loc.column + 1, library: false } };
  });
}

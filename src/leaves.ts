import type { Context, Req } from './context';

/** Where a recorded value entered the page. */
export type Origin = { /** When it arrived, counted in arrivals. */ order?: number } & (
  | { kind: 'response'; req: Req }
  | { kind: 'storage'; area: 'local' | 'session'; key: string; context: Context }
  | { kind: 'input'; label: string; context: Context }
  | { kind: 'html'; from: string });

/** An object or array inside the data. Paths are only spelled out when somebody asks. */
export interface Branch { parent?: Branch; key: string | number; array: boolean; leaves: Leaf[]; branches: Branch[]; origin: Origin }
export interface Leaf { branch: Branch; key: string | number | undefined; value: unknown; /** The number of items in the array `branch`. */ count?: true }

export const LIMITS = { responses: 200, values: 50_000, bodyChars: 1_000_000 };

export interface Collected { origin: Origin; leaves: Leaf[]; root: Branch; truncated: boolean }

let arrivals = 0;
/** How many values had arrived so far. A write can't have used anything that arrived after it. */
export const arrivalCount = (): number => arrivals;
export const nextArrival = (): number => ++arrivals;

/** Walks parsed data breadth-first, so a cut-off keeps the outer fields and loses the deep ones. */
export function collect(origin: Origin, value: unknown, maxChars = LIMITS.bodyChars, maxLeaves = 20_000): Collected {
  if (origin.kind !== 'html') origin.order ??= nextArrival();
  const root: Branch = { key: '$', array: false, leaves: [], branches: [], origin };
  const leaves: Leaf[] = [];
  let chars = 0, truncated = false;
  const queue: [unknown, Branch][] = [];
  const visit = (v: unknown, branch: Branch, key: string | number | undefined): void => {
    if (typeof v === 'object' && v !== null) {
      const child: Branch = key === undefined ? branch : { parent: branch, key, array: false, leaves: [], branches: [], origin };
      child.array = Array.isArray(v);
      if (key !== undefined) branch.branches.push(child);
      queue.push([v, child]);
      return;
    }
    const leaf: Leaf = { branch, key, value: v };
    leaves.push(leaf);
    branch.leaves.push(leaf);
    chars += typeof v === 'string' ? v.length + 2 : 8;
    if (typeof key === 'string') chars += key.length + 3;
  };
  visit(value, root, undefined);
  for (let i = 0; i < queue.length && !truncated; i++) {
    const [node, branch] = queue[i]!;
    const keys = Array.isArray(node) ? node.keys() : Object.keys(node as object);
    if (Array.isArray(node)) leaves.push({ branch, key: 'length', value: node.length, count: true });
    for (const key of keys) {
      if (chars > maxChars || leaves.length >= maxLeaves || queue.length > maxLeaves) { truncated = true; break; }
      visit((node as Record<string | number, unknown>)[key], branch, key);
    }
  }
  return { origin, leaves, root, truncated };
}

const segment = (key: string | number): string =>
  typeof key === 'number' ? `[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;

export function branchPath(branch: Branch): string {
  return branch.parent ? branchPath(branch.parent) + segment(branch.key) : '$';
}
export const leafPath = (leaf: Leaf): string => branchPath(leaf.branch) + (leaf.key === undefined ? '' : segment(leaf.key));
/** The path with list positions blanked, so rows of one list compare equal. */
export const pathShape = (path: string): string => path.replace(/\[\d+\]/g, '[]');

/** Everything remembered, oldest first, inside fixed limits. */
export const store = {
  entries: [] as Collected[],
  total: 0,
  dropped: 0,
  add(entry: Collected): void {
    this.entries.push(entry);
    this.total += entry.leaves.length;
    while (this.entries.length > 1 && (this.entries.length > LIMITS.responses || this.total > LIMITS.values)) {
      this.total -= this.entries.shift()!.leaves.length;
      this.dropped++;
    }
  },
  clear(): void { this.entries = []; this.total = 0; this.dropped = 0; },
};

import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Explanation } from '../../src/types';
import { startServer, type FixtureServer } from './server';

export const test = base.extend<{ explain: (selector: string) => Promise<Explanation> }, { server: FixtureServer }>({
  server: [async ({}, use) => { const s = await startServer(); await use(s); await s.close(); }, { scope: 'worker' }],
  baseURL: async ({ server }, use) => use(server.url),
  explain: async ({ page }, use) => use((selector) => explainOn(page, selector)),
});

export const explainOn = (page: Page, selector: string): Promise<Explanation> =>
  page.evaluate((s) => (window as any).__because.explain(s), selector);

/** The response an explanation settled on, as [url path, field path]. */
export function field(e: Explanation): [string, string] | undefined {
  const s = e.source?.value;
  if (s?.kind !== 'response') return undefined;
  const r = e.requests.find((q) => q.id === s.request);
  return r && [new URL(r.url).pathname, s.path];
}
export { expect };

import type { Explanation } from './types';

export type * from './types';
export { asText } from './copy';

/** The browser script, put in here by the build. */
declare const __SCRIPT__: string;

// Only the few methods that are used, so that any version of Playwright fits.
interface Scripted { addInitScript(script: { content: string }): Promise<unknown> }
export interface LocatorLike { first(): LocatorLike; evaluate<R>(run: (el: any) => R): Promise<R> }
export interface PageLike extends Scripted {
  url(): string;
  evaluate(script: string): Promise<unknown>;
  locator(selector: string): LocatorLike;
}
export interface ContextLike extends Scripted { pages(): PageLike[] }

/**
 * Starts Because in a page, or in every page of a context, before the page's own scripts run.
 * Call it before `page.goto()`. On a page that is already open it works from then on.
 */
export async function install(target: PageLike | ContextLike): Promise<void> {
  await target.addInitScript({ content: __SCRIPT__ });
  const pages = 'pages' in target ? target.pages() : [target];
  for (const page of pages) if (page.url() !== 'about:blank') await page.evaluate(`${__SCRIPT__}\n;undefined`);
}

/** Waits for an element and explains why it shows what it shows. Takes any Playwright selector or a locator. */
export async function why(page: PageLike, target: string | LocatorLike): Promise<Explanation> {
  const locator = typeof target === 'string' ? page.locator(target) : target;
  const answer: Explanation | undefined = await locator.first().evaluate(async (el) => window.__because?.explain(el));
  if (!answer) throw new Error('Because is not running on this page. Call `await install(page)` before `page.goto()`.');
  return answer;
}

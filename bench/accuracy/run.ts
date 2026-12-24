// Asks Because about every labelled element and counts how often it was right.
// Run `npm run build` first, then `npm run bench:accuracy`.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { appConfig } from '../../tests/e2e/apps.ts';
import setup from '../../tests/e2e/setup.ts';
import { startServer } from '../../tests/e2e/server.ts';
import type { Explanation, Source, Trigger } from '../../src/types.ts';
import { benchApi } from './api.ts';
import { sheets, type Truth } from './labels.ts';

const here = import.meta.dirname;
const PLUGIN = { orders: 'react', library: 'vue', weather: 'axios', profile: 'svelte' } as const;
await Promise.all([setup(), ...Object.entries(PLUGIN).map(([name, kind]) => {
  const config = appConfig(kind);
  return build({ ...config, root: resolve(here, 'apps', name), build: { ...config.build, outDir: resolve(here, '../.built', name) } });
})]);

/** An answer in the same words as the labels. */
function inWords(s: Source | undefined, e: Explanation): string {
  if (!s) return '';
  if (s.kind === 'response') return `${new URL(e.requests.find((r) => r.id === s.request)!.url).pathname} ${s.path}`;
  if (s.kind === 'storage') return `storage:${s.area}:${s.key}`;
  if (s.kind === 'input') return `input:${s.label}`;
  if (s.kind === 'html') return s.path ? `embedded ${s.path}` : 'html';
  return 'none';
}
const started = (t: Trigger): string => (t.kind === 'event' ? t.label : t.kind);

type Verdict = 'right' | 'wrong' | 'unknown';
interface Result { page: string; group: string; selector: string; text: string; truth: Truth; said: string; confidence?: string; verdict: Verdict; trigger: Verdict | 'not labelled'; triggerSaid: string }

function judge(truth: Truth, said: string): Verdict {
  if (!said) return 'unknown';
  return ([] as string[]).concat(truth).includes(said) ? 'right' : 'wrong';
}

const server = await startServer(benchApi);
const browser = await chromium.launch();
const results = (await Promise.all(sheets.map(async (sheet): Promise<Result[]> => {
  const page = await browser.newPage({ baseURL: server.url });
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, sheet.storage ?? {});
  await page.goto(sheet.url);
  await sheet.run(page);
  const out: Result[] = [];
  for (const [selector, truth, trigger] of sheet.labels) {
    const e: Explanation = await page.locator(selector).first().evaluate((el) => (window as any).__because.explain(el));
    const said = inWords(e.source?.value, e), start = started(e.trigger);
    out.push({
      page: sheet.name, group: sheet.group, selector, text: e.text.replace(/^http:\/\/127\.0\.0\.1:\d+/, ''), truth, said: said || (e.alternatives.length ? `one of ${e.alternatives.length}` : ''),
      confidence: e.source?.confidence, verdict: judge(truth, said),
      trigger: trigger === '?' ? 'not labelled' : start === 'unknown' ? 'unknown' : start === trigger ? 'right' : 'wrong', triggerSaid: start,
    });
  }
  await page.close();
  return out;
}))).flat();
await browser.close();
await server.close();

const count = (list: Result[], test: (r: Result) => boolean) => list.filter(test).length;
const summary = (list: Result[]) => {
  const known = list.filter((r) => r.truth !== 'none');
  const none = list.filter((r) => r.truth === 'none');
  const timed = list.filter((r) => r.trigger !== 'not labelled');
  return {
    elements: list.length,
    withSource: { total: known.length, right: count(known, (r) => r.verdict === 'right'), wrong: count(known, (r) => r.verdict === 'wrong'), unknown: count(known, (r) => r.verdict === 'unknown') },
    withoutSource: { total: none.length, right: count(none, (r) => r.verdict !== 'wrong'), wrong: count(none, (r) => r.verdict === 'wrong') },
    confirmed: { total: count(list, (r) => r.confidence === 'confirmed'), wrong: count(list, (r) => r.confidence === 'confirmed' && r.verdict === 'wrong') },
    likely: { total: count(list, (r) => r.confidence === 'likely'), wrong: count(list, (r) => r.confidence === 'likely' && r.verdict === 'wrong') },
    trigger: { total: timed.length, right: count(timed, (r) => r.trigger === 'right'), wrong: count(timed, (r) => r.trigger === 'wrong'), unknown: count(timed, (r) => r.trigger === 'unknown') },
  };
};
const report = { all: summary(results), fixtures: summary(results.filter((r) => r.group === 'fixtures')), fresh: summary(results.filter((r) => r.group === 'fresh')) };

const misses = results.filter((r) => r.verdict === 'wrong' || (r.verdict === 'unknown' && r.truth !== 'none') || r.trigger === 'wrong' || r.trigger === 'unknown');
for (const r of misses)
  console.log(`${r.verdict.padEnd(7)} ${(r.confidence ?? '-').padEnd(9)} ${r.page}: ${r.selector} ${JSON.stringify(r.text.slice(0, 40))}\n          is ${([] as string[]).concat(r.truth).join(' or ')}; said ${r.said || 'nothing'}; started by: ${r.triggerSaid} (${r.trigger})`);
for (const [name, s] of Object.entries(report)) console.log(`\n${name}`, JSON.stringify(s, null, 1).replace(/\n\s+/g, ' '));

await mkdir(resolve(here, '../results'), { recursive: true });
await writeFile(resolve(here, '../results/accuracy.json'), `${JSON.stringify({ ...report, elements: results }, null, 1)}\n`);

const { withSource, confirmed } = report.all;
if (confirmed.wrong || withSource.right / withSource.total < 0.9) {
  console.error(`\nBelow target: ${confirmed.wrong} wrong "confirmed" (target 0), ${withSource.right} of ${withSource.total} right (target 90%).`);
  process.exitCode = 1;
}

// What Because costs: the same work on a page with it and on a page without it.
// Run `npm run build` first, then `npm run bench:overhead`.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const root = resolve(import.meta.dirname, '../..');
const WRITES = 10_000, ROUNDS = 12;
const script = await readFile(resolve(root, 'dist/because.js'), 'utf8');

/** Each job writes to the page 10,000 times, and draws the result once so that layout is part of the time. */
const jobs = {
  'textContent on 1,000 elements, 10 times each': `for (let i = 0; i < N; i++) cells[i % 1000].textContent = 'value ' + i;`,
  'create an element, set its text, append it': `for (let i = 0; i < N; i++) { const b = document.createElement('b'); b.textContent = 'value ' + i; box.append(b); }`,
  'innerHTML with three elements': `for (let i = 0; i < N; i++) cells[i % 1000].innerHTML = '<b>' + i + '</b><i>x</i><u>y</u>';`,
  'setAttribute': `for (let i = 0; i < N; i++) cells[i % 1000].setAttribute('title', 'value ' + i);`,
  'no writes, 10,000 reads of textContent': `let n = 0; for (let i = 0; i < N; i++) n += cells[i % 1000].textContent.length; box.dataset.n = n;`,
};

async function once(page: Page, code: string): Promise<number> {
  return page.evaluate(`(() => {
    document.body.innerHTML = '<div id="cells">' + '<p>-</p>'.repeat(1000) + '</div><div id="box"></div>';
    const cells = [...document.querySelectorAll('p')], box = document.querySelector('#box'), N = ${WRITES};
    box.offsetHeight;
    // A real page calls through a few functions of its own before it writes.
    const a = (f) => b(f), b = (f) => c(f), c = (f) => f();
    const t = performance.now();
    a(() => { ${code} });
    box.offsetHeight;
    return performance.now() - t;
  })()`) as Promise<number>;
}
const median = (list: number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1]!;

const browser = await chromium.launch();
const open = async (withIt: boolean): Promise<Page> => {
  const page = await (await browser.newContext()).newPage();
  await page.setContent(`<!doctype html><title>Overhead</title>${withIt ? `<script>${script}</script>` : ''}<body>`);
  if ((await page.evaluate('typeof __because')) !== (withIt ? 'object' : 'undefined')) throw new Error('The wrong page');
  return page;
};
const [without, withIt] = [await open(false), await open(true)];
const results = [];
for (const [name, code] of Object.entries(jobs)) {
  const plain: number[] = [], traced: number[] = [];
  // Turn about, so that a busy moment of this computer hits both. The first two rounds only warm up.
  for (let i = -2; i < ROUNDS; i++) {
    const x = await once(without, code), y = await once(withIt, code);
    if (i >= 0) { plain.push(x); traced.push(y); }
  }
  const a = median(plain), b = median(traced);
  results.push({ name, withoutMs: +a.toFixed(1), withMs: +b.toFixed(1), extraMicrosecondsEach: +(((b - a) * 1000) / WRITES).toFixed(1) });
}
await browser.close();

const report = { writes: WRITES, rounds: ROUNDS, browser: `Chromium ${browser.version()}`, computer: `${cpus().length} × ${cpus()[0]?.model ?? 'unknown'}`, results };
console.table(results);
await mkdir(resolve(root, 'bench/results'), { recursive: true });
await writeFile(resolve(root, 'bench/results/overhead.json'), `${JSON.stringify(report, null, 1)}\n`);

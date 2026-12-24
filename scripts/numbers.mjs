// Writes the measured numbers into the Markdown files, between <!-- numbers:NAME --> and <!-- /numbers -->.
// With --check it changes nothing and fails when a file is out of date. The overhead table is not checked,
// because times differ from one computer to the next.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const json = async (name) => JSON.parse(await readFile(`bench/results/${name}.json`, 'utf8'));
const [accuracy, first, overhead] = await Promise.all(['accuracy', 'first-run', 'overhead'].map(json));
const kb = (gzipSync(await readFile('dist/because.js'), { level: 9 }).length / 1000).toFixed(0);
const table = (head, rows) => [head, head.map((_, i) => (i ? '---:' : '---')), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const share = (a, b) => `${a} of ${b} (${Math.floor((a / b) * 100)}%)`;
const { all, fixtures, fresh } = accuracy;

const blocks = {
  sentence: `On ${all.elements} labelled elements across ${new Set(accuracy.elements.map((e) => e.page)).size} pages, it said “confirmed” ${all.confirmed.total} times and was wrong ${all.confirmed.wrong} times. It said “likely” ${all.likely.total} times and was wrong ${all.likely.wrong} times.`,
  first: `On the four pages written after Because worked, the first run got ${first.fresh.withSource.right} of ${first.fresh.withSource.total} sources right, and ${first.fresh.confirmed.wrong} “confirmed” answers were marked wrong.`,
  size: `${kb} kB gzipped`,
  accuracy: table(['', 'Elements', 'Right', 'Wrong', 'Said it didn’t know'], [
    ['Has a source', all.withSource.total, share(all.withSource.right, all.withSource.total), all.withSource.wrong, all.withSource.unknown],
    ['Has no source', all.withoutSource.total, share(all.withoutSource.right, all.withoutSource.total), all.withoutSource.wrong, ''],
    ['What started it', all.trigger.total, share(all.trigger.right, all.trigger.total), all.trigger.wrong, all.trigger.unknown],
  ]),
  confidence: table(['Because said', 'Answers', 'Wrong'], [['confirmed', all.confirmed.total, all.confirmed.wrong], ['likely', all.likely.total, all.likely.wrong]]),
  groups: table(['Elements with a source', 'Total', 'Right', 'Wrong', 'Wrong and “confirmed”'], [
    ['The four new pages, first run', first.fresh.withSource.total, first.fresh.withSource.right, first.fresh.withSource.wrong, first.fresh.confirmed.wrong],
    ['The four new pages, now', fresh.withSource.total, fresh.withSource.right, fresh.withSource.wrong, fresh.confirmed.wrong],
    ['The test fixtures, now', fixtures.withSource.total, fixtures.withSource.right, fixtures.withSource.wrong, fixtures.confirmed.wrong],
  ]),
  overhead: `${table(['10,000 times', 'Without', 'With', 'Added to each'], overhead.results.map((r) => [r.name, `${r.withoutMs} ms`, `${r.withMs} ms`, `${r.extraMicrosecondsEach} µs`]))}

Median of ${overhead.rounds} rounds in ${overhead.browser} on ${overhead.computer}.`,
};

const check = process.argv.includes('--check');
for (const file of ['README.md', 'bench/README.md', 'site/index.html']) {
  if (!existsSync(file)) continue;
  const old = await readFile(file, 'utf8');
  const next = old.replace(/(<!-- numbers:(\w+) -->)([\s\S]*?)(<!-- \/numbers -->)/g, (whole, open, name, body, close) => {
    if (!(name in blocks)) throw new Error(`${file} asks for unknown numbers: ${name}`);
    if (check && name === 'overhead') return whole;
    return body.includes('\n') ? `${open}\n${blocks[name]}\n${close}` : open + blocks[name] + close;
  });
  if (next === old) continue;
  if (check) { console.error(`${file} is out of date. Run: npm run numbers`); process.exitCode = 1; } else { await writeFile(file, next); console.log(`Updated ${file}`); }
}

// The launch notes are for pasting elsewhere, so they have no markers. This looks for the numbers they quote.
if (existsSync('docs/launch.md')) {
  const notes = await readFile('docs/launch.md', 'utf8');
  for (const part of [`${all.elements} elements on ${new Set(accuracy.elements.map((e) => e.page)).size} small pages`, `${all.likely.wrong} of ${all.likely.total} “likely”`, `none of the ${all.confirmed.total - all.confirmed.wrong} “confirmed”`]) {
    if (!notes.includes(part)) { console.error(`docs/launch.md should say: ${part}`); process.exitCode = 1; }
  }
}

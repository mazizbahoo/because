// Makes docs/because.gif from the real demo shop: node scripts/gif.mjs (after npm run build; needs ffmpeg).
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const SCALE = 2, WIDTH = 800, HEIGHT = 764;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let repaired = false; // after the "edit", the server sends the corrected file under the same name
const server = http.createServer((req, res) => {
  let path = new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html');
  if (repaired && path === '/data/thread-indigo.json') path = '/data/thread-indigo-corrected.json';
  readFile(join('dist/site', path)).then((body) => { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }); res.end(body); }, () => { res.writeHead(404); res.end(); });
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const folder = await mkdtemp(join(tmpdir(), 'because-gif-'));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE, colorScheme: 'light', reducedMotion: 'reduce' });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.evaluate(() => {
  // Extra room above the shop, then a caption, a mouse pointer and an editor that the page itself doesn't have.
  document.querySelector('.shop').style.marginTop = '20px';
  const add = (id, css, html = '') => { const el = document.createElement('div'); el.id = id; el.style.cssText = css; el.innerHTML = html; document.documentElement.append(el); return el; };
  add('g-caption', 'position:fixed;inset:auto 0 0 0;height:78px;z-index:2147483646;background:#c0265a;color:#fff;font:650 27px/78px Besley,serif;padding:0 28px;white-space:nowrap');
  add('g-key', 'position:fixed;right:28px;bottom:19px;z-index:2147483647;font:600 20px/36px ui-monospace,monospace;color:#c0265a;background:#fff;border-radius:6px;padding:2px 14px;visibility:hidden', 'Alt');
  add('g-editor', 'position:fixed;left:50px;right:50px;top:330px;z-index:2147483645;background:#15302d;color:#e4efea;border-radius:8px;font:22px/1.7 ui-monospace,"DejaVu Sans Mono",monospace;padding:18px 26px 24px;visibility:hidden;box-shadow:0 18px 60px #0007');
  add('g-mouse', 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;line-height:0', '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M4 2l15 12.5-7 .8 4 7-3.2 1.5-3.8-7.2L4 21z" fill="#fff" stroke="#15302d" stroke-width="1.6" stroke-linejoin="round"/></svg>');
});
await page.evaluate(() => document.fonts.ready);
await page.locator('.shop').evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 14, behavior: 'instant' }));

const frames = [];
async function hold(ms) {
  const file = join(folder, `${String(frames.length).padStart(3, '0')}.png`);
  await page.screenshot({ path: file, animations: 'disabled' });
  frames.push({ file, ms });
}
const say = (text) => page.evaluate((t) => { document.getElementById('g-caption').textContent = t; }, text);
const show = (id, on) => page.evaluate(([i, v]) => { document.getElementById(i).style.visibility = v; }, [id, on ? 'visible' : 'hidden']);
let at = { x: 640, y: 500 };
async function place(p) {
  at = p;
  await page.evaluate(({ x, y }) => { document.getElementById('g-mouse').style.transform = `translate(${x - 5}px,${y - 3}px)`; }, p);
  await page.mouse.move(p.x, p.y);
}
async function moveTo(target, steps = 8, across = 0.5) {
  const box = await target.boundingBox(), from = at, to = { x: box.x + box.width * across, y: box.y + box.height * 0.6 };
  for (let i = 1; i <= steps; i += 1) {
    const t = (1 - Math.cos((Math.PI * i) / steps)) / 2;
    await place({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    await hold(50);
  }
}
async function click() { await page.mouse.down(); await page.mouse.up(); }
const price = page.locator('#thread-price');
const indigo = page.getByLabel('Indigo');

await place(at);
await say('Pick another colour…');
await hold(900);
await moveTo(indigo);
await click();
await price.filter({ hasText: '$0.00' }).waitFor();
await say('…and the price is $0.00. Why?');
await hold(1900);

await say('Alt-click it.');
await show('g-key', true);
await moveTo(price, 8, 0.97);
await page.keyboard.down('Alt');
await place({ x: at.x + 1, y: at.y });
await hold(900);
await click();
await page.keyboard.up('Alt');
await page.getByRole('dialog').waitFor();
await show('g-key', false);
await say('The code, the data, the request, the click.');
await hold(3400);
await say('The code is fine. The data says price: 0.');
await moveTo(page.getByRole('dialog').getByText('price: 0'), 6);
await hold(2400);

await page.keyboard.press('Escape');
const line = (value, color) => `<div style="color:#9dbab3;font-size:17px">data/thread-indigo.json</div><div>{ "colour": "Indigo", <span style="background:${color};padding:3px 4px;border-radius:4px">"price": ${value}</span>,</div><div>&nbsp;&nbsp;"metres": 500, … }</div>`;
const edit = (html) => page.evaluate((h) => { document.getElementById('g-editor').innerHTML = h; }, html);
await edit(line('0', '#c0265a'));
await show('g-editor', true);
await say('So fix the data.');
await hold(1300);
for (const typed of ['', '5', '5.', '5.2']) { await edit(line(typed, '#c0265a')); await hold(130); }
await edit(line('5.25', '#1f7a5c'));
await hold(1300);

repaired = true;
await show('g-editor', false);
await page.getByLabel('Madder').check();
await price.filter({ hasText: '$4.50' }).waitFor();
await moveTo(indigo, 4);
await click();
await price.filter({ hasText: '$5.25' }).waitFor();
await say('Because: ask a web page why.');
await hold(2800);

await browser.close();
server.close();
const list = join(folder, 'frames.txt');
await writeFile(list, [...frames, frames.at(-1)].map(({ file, ms }) => `file '${file}'\nduration ${ms / 1000}`).join('\n'));
const filter = `fps=20,mpdecimate=max=0:hi=1:lo=1:frac=0.0001,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', filter, '-fps_mode', 'vfr', '-final_delay', '280', 'docs/because.gif']);
if (process.argv[2]) for (const { file } of frames) await copyFile(file, join(process.argv[2], file.slice(-7)));
await rm(folder, { recursive: true });
const size = (await stat('docs/because.gif')).size;
console.log(`docs/because.gif: ${(size / 1e6).toFixed(2)} MB, ${frames.length} frames, ${frames.reduce((t, f) => t + f.ms, 0) / 1000} s`);
if (size > 5e6) throw new Error('The GIF must stay under 5 MB.');

import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, createServer } from 'vite';
import { expect, explainOn, field, test } from './test';

// The built file, because that is what a project gets.
const { default: because } = await import(new URL('../../dist/vite.js', import.meta.url).href);

const root = resolve(import.meta.dirname, '../fixtures/apps/early');
const config = { configFile: false as const, root, logLevel: 'error' as const, cacheDir: 'node_modules/.vite-test-early', plugins: [because()] };

for (const base of ['/', '/shop/'])
  test(`the Vite plugin starts Because before any module, under ${base}`, async ({ page }) => {
    const dev = await createServer({ ...config, base, server: { port: 0, host: '127.0.0.1', watch: null } });
    try {
      await dev.listen();
      await page.goto(dev.resolvedUrls!.local[0]!);
      await expect(page.locator('#shop')).toHaveText('Kiln & Co');
      const e = await explainOn(page, '#shop');
      expect(field(e)).toEqual([`${base}settings.json`, '$.shopName']);
      expect(e.source!.confidence).toBe('confirmed');
      expect(e.trigger).toEqual({ kind: 'load' });
      expect(e.write!.frame).toMatchObject({ line: 2 });
      expect(await page.evaluate(() => (window as any).__because.startedLate)).toBe(false);
    } finally { await dev.close(); }
  });

test('the Vite plugin adds nothing to a production build', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'because-'));
  await build({ ...config, build: { outDir, emptyOutDir: true } });
  const files = await readdir(outDir, { recursive: true, withFileTypes: true });
  const text = (await Promise.all(files.filter((f) => f.isFile()).map((f) => readFile(join(f.parentPath, f.name), 'utf8')))).join('\n');
  expect(text).toContain('Early');
  expect(text).not.toContain('because');
  await rm(outDir, { recursive: true });
});

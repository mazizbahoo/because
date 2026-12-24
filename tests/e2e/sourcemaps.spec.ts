import { createServer, type ViteDevServer } from 'vite';
import { appConfig } from './apps';
import { expect, test } from './test';

for (const [build, kind] of [['axios', 'external'], ['axios-inline', 'inline']] as const)
  test(`${kind} source map: original file, line and function`, async ({ page, explain }) => {
    await page.goto(`/built/${build}/index.html`);
    await page.click('li:nth-child(2) button');
    await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
    const e = await explain('#cost');
    expect(e.write!.frame).toMatchObject({ fn: 'pick', line: 16, library: false });
    expect(e.write!.frame!.file).toMatch(/apps\/axios\/main\.js$/);
    // axios's own frames are there, marked as library code, and the first own frame is the caller.
    const frames = e.requests[0]!.frames;
    expect(frames[0]).toMatchObject({ library: true });
    expect(frames[0]!.file).toContain('node_modules/axios');
    const row = await explain('li:nth-child(1) .price');
    expect(row.write!.frame).toMatchObject({ fn: 'loadMugs', line: 9 });
  });

test('jQuery frames are skipped to the line that called jQuery', async ({ page, explain }) => {
  await page.goto('/built/jquery/index.html');
  await page.click('li:nth-child(2) button');
  await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
  const e = await explain('#cost');
  expect(e.write!.frame).toMatchObject({ fn: 'drawDetail', line: 15 });
  expect(e.requests[0]!.frames.find((f) => !f.library)).toMatchObject({ fn: 'pick', line: 19 });
});

test('Svelte: the component file and line', async ({ page, explain }) => {
  await page.goto('/built/svelte/index.html');
  await page.click('li:nth-child(2) button');
  await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
  expect((await explain('#cost')).write!.frame!.file).toMatch(/svelte\/MugDetail\.svelte$/);
});

test('without a map: the bundled location, and it says so', async ({ page, explain, baseURL }) => {
  await page.goto('/built/react-nomap/index.html');
  await expect(page.locator('li')).toHaveCount(3);
  const e = await explain('li .price');
  expect(e.write!.frame!.file).toContain(`${baseURL}/built/react-nomap/assets/index-`);
  expect(e.notes.join(' ')).toContain('no source map');
});

test('plain scripts are not accused of missing a map', async ({ page, explain }) => {
  await page.goto('/vanilla.html');
  await page.click('#blue');
  await expect(page.locator('#stock')).toHaveText('3 left');
  expect((await explain('#price')).notes).toEqual([]);
});

test('asking twice fetches a script and its map once, and nothing before being asked', async ({ page, explain }) => {
  const fetched: string[] = [];
  await page.goto('/built/axios/index.html');
  await expect(page.locator('li')).toHaveCount(3);
  page.on('request', (r) => fetched.push(new URL(r.url()).pathname));
  await page.waitForTimeout(50);
  expect(fetched).toEqual([]);
  await explain('li .price');
  await explain('li .price');
  await explain('h1');
  expect(fetched.filter((f) => f.endsWith('.map')).length).toBe(1);
  expect(fetched.length).toBeLessThanOrEqual(2);
});

test('hard-coded text is confirmed when the source shows it at the line that wrote it', async ({ page, explain }) => {
  await page.goto('/built/svelte/index.html');
  const e = await explain('h1');
  expect(e.source).toMatchObject({ value: { kind: 'code' }, confidence: 'confirmed' });
  await page.goto('/sources.html');
  await page.click('#hard');
  expect((await explain('#hard-out')).source).toMatchObject({ value: { kind: 'code' }, confidence: 'confirmed' });
  expect((await explain('#sum-out')).source!.confidence).toBe('likely');
});

test.describe('Vite dev server', () => {
  const servers: ViteDevServer[] = [];
  test.afterAll(() => Promise.all(servers.map((s) => s.close())));
  for (const [app, file, fn, line] of [
    ['react', 'App.jsx', 'MugDetail', 17], ['svelte', 'MugDetail.svelte', undefined, 8], ['axios', 'main.js', 'pick', 16],
  ] as const)
    test(app, async ({ page, explain, baseURL }) => {
      const dev = await createServer({
        ...appConfig(app), base: '/', cacheDir: `node_modules/.vite-test-maps-${app}`,
        server: { port: 0, host: '127.0.0.1', proxy: { '/api': baseURL!, '/because.js': baseURL! } },
      });
      servers.push(dev);
      await dev.listen();
      await page.goto(dev.resolvedUrls!.local[0]!);
      await page.click('li:nth-child(2) button');
      await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
      const { frame } = (await explain('#cost')).write!;
      expect(frame!.file.endsWith(file)).toBe(true);
      expect(frame).toMatchObject({ line, library: false, ...(fn ? { fn } : {}) });
      const request = (await explain('li .price')).requests[0]!.frames.find((f) => !f.library);
      expect(request).toMatchObject({ fn: 'loadMugs' });
    });
});

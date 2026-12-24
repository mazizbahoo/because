import { createServer, type ViteDevServer } from 'vite';
import { APPS, appConfig } from './apps';
import { expect, field, test } from './test';

const EXPECTED = [
  ['li:nth-child(2) button', '/api/mugs', '$.items[1].name', 'load'],
  ['li:nth-child(1) .price', '/api/mugs', '$.items[0].price', 'load'],
  ['li:nth-child(2) .price', '/api/mugs', '$.items[1].price', 'load'],
  ['li:nth-child(3) .price', '/api/mugs', '$.items[2].price', 'load'],
  ['#detail h2', '/api/mug/102', '$.name', 'event'],
  ['#cost', '/api/mug/102', '$.price', 'event'],
  ['#colour', '/api/mug/102', '$.colour', 'event'],
] as const;

for (const app of APPS)
  test(`${app}, production build: list, detail and formatted number`, async ({ page, explain }) => {
    await page.goto(`/built/${app}/index.html`);
    await page.click('li:nth-child(2) button');
    await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
    for (const [selector, url, path, trigger] of EXPECTED) {
      const e = await explain(selector);
      expect.soft([selector, field(e), e.trigger.kind]).toEqual([selector, [url, path], trigger]);
    }
    const cost = await explain('#cost');
    expect(cost.text).toBe('$12.50');
    expect(cost.source!.value).toMatchObject({ transform: 'cents ÷ 100', raw: 1250 });
    expect(cost.trigger).toEqual({ kind: 'event', type: 'click', label: 'Red mug' });
    expect((await explain('h1')).source?.value.kind).not.toBe('response');
    // Vue keeps component names in production. React's are shortened by the bundler, and a wrong name is worse than none.
    const component = { react: undefined, vue: 'MugDetail' }[app as string];
    expect(cost.write!.component).toBe(component);
  });

test.describe('development builds name the component', () => {
  const servers: ViteDevServer[] = [];
  test.afterAll(() => Promise.all(servers.map((s) => s.close())));
  for (const app of ['react', 'vue'] as const)
    test(app, async ({ page, explain, baseURL }) => {
      const dev = await createServer({
        ...appConfig(app), base: '/', cacheDir: `node_modules/.vite-test-${app}`,
        server: { port: 0, host: '127.0.0.1', proxy: { '/api': baseURL!, '/because.js': baseURL! } },
      });
      servers.push(dev);
      await dev.listen();
      await page.goto(dev.resolvedUrls!.local[0]!);
      await page.click('li:nth-child(2) button');
      await expect(page.locator('#colour')).toHaveText('Glaze: Post box red');
      for (const [selector, component] of [['li:nth-child(2) .price', 'MugRow'], ['#cost', 'MugDetail'], ['h1', 'App']] as const)
        expect.soft([selector, (await explain(selector)).write?.component]).toEqual([selector, component]);
    });
});

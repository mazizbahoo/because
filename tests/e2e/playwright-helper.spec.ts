import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { test as plain } from '@playwright/test';
import { asText, install, why } from '../../dist/playwright.js';
import { expect, field, test as served } from './test';

const run = promisify(execFile);

// These use a page without the script that the other fixtures load themselves.
served('install() before the page opens, then why()', async ({ page, baseURL }) => {
  await install(page);
  await page.goto('/without.html');
  await page.click('#blue');
  const e = await why(page, '#price');
  expect(e).toMatchObject({ text: '$0.00', verdict: 'traced', write: { frame: { fn: 'showPrice', line: 9 } }, trigger: { label: 'Blue' } });
  expect(field(e)).toEqual(['/api/product/7', '$.price']);
  expect(asText(e, page.url())).toContain('`showPrice()`');
  expect(asText(e, page.url())).toContain(`${baseURL}/without.html`);
});

served('why() takes any Playwright selector or locator and waits for the element', async ({ page }) => {
  await install(page);
  await page.goto('/without.html');
  const later = why(page, page.locator('#stock', { hasText: '3 left' }));
  await page.click('#blue');
  expect((await later).text).toBe('3 left');
  expect((await why(page, 'text=3 left')).selector).toBe('#stock');
});

served('install() works on a whole context, and on a page that is already open', async ({ page, context }) => {
  await page.goto('/without.html');
  await install(page);
  await page.click('#blue');
  await expect(page.locator('#price')).toHaveText('$0.00');
  const e = await why(page, '#price');
  expect(field(e)).toEqual(['/api/product/7', '$.price']);
  await install(context);
  const second = await context.newPage();
  await second.goto('/without.html');
  expect((await why(second, '#title')).source?.value.kind).toBe('html');
});

served('why() without install() says what to do', async ({ page }) => {
  await page.goto('/without.html');
  await expect(why(page, '#title')).rejects.toThrow(/install\(page\)/);
});

plain.describe('the skill', () => {
  const root = resolve(import.meta.dirname, '../..');

  plain('has the front matter an agent needs', async () => {
    const text = await readFile(join(root, 'skill/because/SKILL.md'), 'utf8');
    const head = /^---\nname: because\ndescription: (.+)\n---\n/.exec(text);
    expect(head).not.toBeNull();
    expect(head![1]!.length).toBeLessThan(1024);
    expect(head![1]).toMatch(/^Use when/);
  });

  served('its script runs as written', async ({ server }, info) => {
    const text = await readFile(join(root, 'skill/because/SKILL.md'), 'utf8');
    const script = /```js\n( *\/\/ why\.mjs[\s\S]+?)```/.exec(text)![1]!.replace(/^ {3}/gm, '');
    const folder = info.outputPath('project');
    await mkdir(join(folder, 'node_modules/@playwright'), { recursive: true });
    await symlink(root, join(folder, 'node_modules/because-why'), 'junction');
    await symlink(dirname(createRequire(import.meta.url).resolve('playwright/package.json')), join(folder, 'node_modules/playwright'), 'junction');
    await writeFile(join(folder, 'why.mjs'), script);
    const { stdout } = await run(process.execPath, ['why.mjs', `${server.url}/without.html`, '#price', '#blue'], { cwd: folder });
    expect(stdout).toContain('showPrice()');
    expect(stdout).toContain('/api/product/7');
    await rm(folder, { recursive: true, force: true });
  });
});

plain('the CommonJS build and the type declarations work for a plain TypeScript project', async ({}, info) => {
  const root = resolve(import.meta.dirname, '../..');
  const folder = info.outputPath('types');
  await mkdir(join(folder, 'node_modules/@playwright'), { recursive: true });
  await symlink(root, join(folder, 'node_modules/because-why'), 'junction');
  await symlink(join(root, 'node_modules/@playwright/test'), join(folder, 'node_modules/@playwright/test'), 'junction');
  await writeFile(join(folder, 'package.json'), '{"type":"commonjs"}');
  const body = `import { chromium, test } from '@playwright/test';
import { install, why, asText, type Explanation } from 'because-why/playwright';
import { because } from 'because-why';
test('x', async ({ page, context }) => {
  await install(page); await install(context);
  const e: Explanation = await why(page, page.locator('#a'));
  const code: 'confirmed' | 'likely' | undefined = e.write?.confidence;
  // @ts-expect-error the text is a string, so this proves that the types are found
  const wrong: number = e.text;
  console.log(asText(e), code, wrong, because?.version, chromium);
});
`;
  await writeFile(join(folder, 'a.cts'), body);
  await writeFile(join(folder, 'b.mts'), body);
  await writeFile(join(folder, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { noEmit: true, strict: true, module: 'node20', target: 'es2022', lib: ['es2022', 'dom'], types: ['node'], typeRoots: [join(root, 'node_modules/@types')] }, files: ['a.cts', 'b.mts'],
  }));
  const tsc = join(root, 'node_modules/typescript/bin/tsc');
  await run(process.execPath, [tsc, '-p', '.'], { cwd: folder })
    .catch((e: { stdout: string }) => { throw new Error(e.stdout); });
  const { stdout } = await run(process.execPath, ['-e', 'console.log(Object.keys(require("because-why/playwright")).sort().join())'], { cwd: folder });
  expect(stdout.trim()).toBe('asText,install,why');
});

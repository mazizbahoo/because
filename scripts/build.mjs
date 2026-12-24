import { build, transform } from 'esbuild';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { minify } from 'terser';
import { zip } from './zip.mjs';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
await rm('dist', { recursive: true, force: true });

const minifiedCss = {
  name: 'minified-css',
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, async ({ path }) => ({
      contents: (await transform(await readFile(path, 'utf8'), { loader: 'css', minify: true })).code.trim(), loader: 'text',
    }));
  },
};
const shared = { bundle: true, target: 'es2022', legalComments: 'none', plugins: [minifiedCss], logLevel: 'warning', define: { __VERSION__: JSON.stringify(version) } };
const banner = { js: `/*! because-why ${version} | MIT | Muhammad Aziz Bahoo */` };

// The script tag build. The sourceURL gives our own frames one recognisable name in stack traces.
const script = await build({ ...shared, entryPoints: ['src/index.ts'], format: 'iife', write: false });
const { code } = await minify(script.outputFiles[0].text, { ecma: 2020, compress: { passes: 3 }, mangle: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/because.js', `${banner.js}\n${code}\n//# sourceURL=because-why.js\n`);
await build({ ...shared, entryPoints: ['src/index.ts'], outfile: 'dist/index.js', format: 'esm', minifySyntax: true, banner });
const node = {
  ...shared, platform: 'node',
  define: { ...shared.define, __SCRIPT__: JSON.stringify(await readFile('dist/because.js', 'utf8')) },
};
await build({ ...node, entryPoints: ['src/playwright.ts', 'src/vite.ts'], outdir: 'dist', format: 'esm' });
await build({ ...node, entryPoints: ['src/playwright.ts'], outfile: 'dist/playwright.cjs', format: 'cjs' });
const tsc = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { stdio: 'inherit' });

// Node's own resolution, which TypeScript follows for packages, wants full file names. A CommonJS project
// also needs declarations of its own kind.
for (const file of await readdir('dist')) {
  if (!file.endsWith('.d.ts')) continue;
  if (!/^(?:index|playwright|types|copy|vite)\./.test(file)) { await rm(`dist/${file}`); continue; }
  const text = (await readFile(`dist/${file}`, 'utf8')).replace(/(from |import\()'(\.\/[\w-]+)'/g, "$1'$2.js'");
  await writeFile(`dist/${file}`, text);
  if (!/^(?:index|vite)\./.test(file)) await writeFile(`dist/${file.replace('.d.ts', '.d.cts')}`, text.replace(/(\.\/[\w-]+)\.js'/g, "$1.cjs'"));
}

// The extension, as a folder to load unpacked and as the zip file that the Chrome Web Store takes.
const manifest = { ...JSON.parse(await readFile('extension/manifest.json', 'utf8')), version };
const parts = [
  ['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))],
  ['because.js', await readFile('dist/because.js')],
  ...await Promise.all(['background.js', 'popup.html', 'popup.css', 'popup.js', ...[16, 32, 48, 128].map((n) => `icons/${n}.png`)]
    .map(async (name) => [name, await readFile(`extension/${name}`)])),
];
await mkdir('dist/extension/icons', { recursive: true });
for (const [name, data] of parts) await writeFile(`dist/extension/${name}`, data);
await writeFile('dist/because-extension.zip', zip(parts));

await import('./site.mjs');

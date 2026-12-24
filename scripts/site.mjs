// Puts the website together in dist/site, with the script and the extension that were just built.
import { cp, rm } from 'node:fs/promises';

await rm('dist/site', { recursive: true, force: true });
await cp('site', 'dist/site', { recursive: true });
for (const file of ['because.js', 'because-extension.zip']) await cp(`dist/${file}`, `dist/site/${file}`);

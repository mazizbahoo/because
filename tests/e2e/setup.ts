import { build } from 'vite';
import { APPS, appConfig } from './apps.ts';

/** Builds every framework fixture the way a real site is built: bundled, minified, with a source map. */
export default async function setup(): Promise<void> {
  await Promise.all([
    ...APPS.map((app) => build(appConfig(app))),
    build({ ...appConfig('react', 'react-nomap'), build: { ...appConfig('react', 'react-nomap').build, sourcemap: false } }),
    build({ ...appConfig('axios', 'axios-inline'), build: { ...appConfig('axios', 'axios-inline').build, sourcemap: 'inline' } }),
  ]);
  // Vite sets this while building, and the tests' own development servers would inherit it.
  delete process.env.NODE_ENV;
}

import { resolve } from 'node:path';
import type { InlineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import vue from '@vitejs/plugin-vue';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export const APPS = ['react', 'vue', 'svelte', 'jquery', 'axios'] as const;
export type App = (typeof APPS)[number];

const fixtures = resolve(import.meta.dirname, '..', 'fixtures');

export const appConfig = (app: App, outName: string = app): InlineConfig => ({
  configFile: false,
  root: resolve(fixtures, 'apps', app),
  base: './',
  logLevel: 'error',
  plugins: [app === 'react' && react(), app === 'vue' && vue(), app === 'svelte' && svelte({ configFile: false })],
  build: { outDir: resolve(fixtures, '.built', outName), emptyOutDir: true, sourcemap: true },
});

/** The browser script, put in here by the build. */
declare const __SCRIPT__: string;

/** Only the part of a Vite plugin that is used, so that any version of Vite fits. */
export interface BecausePlugin {
  name: string;
  apply: 'serve';
  transformIndexHtml(): { tag: string; children: string; injectTo: 'head-prepend' }[];
}

/**
 * Starts Because on the development server, before any script of the app. A production build doesn't get it.
 * An import can't do that, because a module runs only after everything it imports has run.
 */
export default function because(): BecausePlugin {
  return {
    name: 'because-why',
    apply: 'serve',
    transformIndexHtml: () => [{ tag: 'script', children: __SCRIPT__.replace(/<\/(?=script)/gi, '<\\/'), injectTo: 'head-prepend' }],
  };
}

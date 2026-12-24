import { installContext, uninstallContext } from './context';
import { explainElement, setStartedLate } from './explain';
import { store } from './leaves';
import { installLocal, uninstallLocal } from './local';
import { quietly } from './natives';
import { installNetwork, resetNetwork } from './network';
import { close, installPanel, open, uninstallPanel } from './panel';
import { activate, deactivate } from './patch';
import { installSinks } from './sinks';
import type { Explanation } from './types';

declare const __VERSION__: string;

export interface Because {
  readonly version: string;
  /** True when Because started after the page had loaded, so it missed what happened before. */
  readonly startedLate: boolean;
  /** Explains an element, or the first element that matches a CSS selector. */
  explain(target: Element | string): Promise<Explanation>;
  /** Explains an element and shows the answer in the panel. */
  open(target: Element | string): Promise<Explanation>;
  /** Closes the panel. */
  close(): void;
  /** Puts back every function Because patched and forgets everything it recorded. */
  uninstall(): void;
}

declare global { interface Window { __because?: Because } }

function find(target: Element | string): Element {
  if (typeof target !== 'string') return target;
  const el = document.querySelector(target);
  if (!el) throw new Error(`Because: nothing on this page matches "${target}"`);
  return el;
}

export function install(): Because {
  if (window.__because) return window.__because;
  const late = document.readyState !== 'loading';
  setStartedLate(late);
  // First, so that an Alt-click is seen by the panel before anything else on the page.
  installPanel();
  activate();
  installContext(document.readyState === 'complete');
  installNetwork();
  installSinks();
  installLocal();

  const because: Because = {
    version: __VERSION__,
    startedLate: late,
    explain: async (target) => explainElement(find(target)),
    open: async (target) => open(find(target)),
    close,
    uninstall() {
      uninstallPanel();
      deactivate();
      uninstallContext();
      uninstallLocal();
      resetNetwork();
      store.clear();
      delete window.__because;
    },
  };
  Object.defineProperty(window, '__because', { value: because, configurable: true, enumerable: false, writable: false });
  return because;
}

/** Undefined when there is no page, for example while a framework renders on the server. */
export const because: Because | undefined = typeof window === 'undefined' || typeof document === 'undefined' ? undefined : quietly(install);

export type * from './types';

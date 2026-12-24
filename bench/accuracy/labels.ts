import type { Page } from '@playwright/test';

/**
 * Where each value on these pages really comes from. Written by reading the pages' source code, not by
 * running Because.
 *
 *   '/api/x $.path'   that field of that response
 *   'storage:local:k' a key in web storage
 *   'input:Label'     something typed into that field
 *   'html'            the page as the server sent it
 *   'embedded $.path' JSON inside the page's HTML
 *   'none'            no single place: written in the code, or worked out from several values
 *
 * An array means that any of them is a right answer. That is for text that holds more than one value, and for
 * words written in the code but picked by a field, such as `paid ? 'Paid' : 'Open'`.
 */
export type Truth = string | string[];
/** [selector, where the value comes from, what started it: 'load', 'timer' or the name of the control] */
export type Label = [selector: string, truth: Truth, trigger: string];
export interface Sheet { name: string; url: string; group: 'fixtures' | 'fresh'; storage?: Record<string, string>; run: (page: Page) => Promise<unknown>; labels: Label[] }

const mug = (i: number, f: string) => `/api/mugs $.items[${i}].${f}`;
const shown = (page: Page, selector: string, text: string | RegExp) =>
  page.locator(selector).filter({ hasText: text }).first().waitFor();

const frameworks: Sheet[] = ['react', 'vue', 'svelte', 'jquery', 'axios'].map((app) => ({
  name: `${app} list and detail`, url: `/built/${app}/index.html`, group: 'fixtures',
  run: async (page) => { await page.click('li:nth-child(2) button'); await shown(page, '#colour', 'Post box red'); },
  labels: [
    ['h1', 'none', 'load'],
    ...[0, 1, 2].flatMap((i): Label[] => [
      [`li:nth-child(${i + 1}) button`, mug(i, 'name'), 'load'], [`li:nth-child(${i + 1}) .price`, mug(i, 'price'), 'load']]),
    ['#detail h2', '/api/mug/102 $.name', 'Red mug'], ['#cost', '/api/mug/102 $.price', 'Red mug'], ['#colour', '/api/mug/102 $.colour', 'Red mug'],
  ],
}));

export const sheets: Sheet[] = [
  ...frameworks,
  {
    name: 'hard cases for matching', url: '/confidence.html', group: 'fixtures',
    run: async (page) => {
      await page.click('#load');
      await shown(page, '#count', '3 of 4');
      for (const step of ['later', 'promo', 'counters', 'zero', 'twins', 'collected', 'together', 'split']) await page.evaluate((s) => (window as any).steps[s](), step);
      await page.click('#cblue'); await page.click('#cred');
      await shown(page, '#variant', '18.50');
    },
    labels: [
      ...[0, 1, 2].flatMap((i): Label[] => [
        [`#mugs li:nth-child(${i + 1}) h3`, mug(i, 'name'), 'Load mugs'], [`#mugs li:nth-child(${i + 1}) span`, mug(i, 'price'), 'Load mugs'], [`#mugs li:nth-child(${i + 1}) i`, mug(i, 'stock'), 'Load mugs']]),
      ['#count', ['/api/mugs $.items', '/api/mugs $.total'], 'Load mugs'],
      ['#headline', '/api/banner $.headline', '?'], ['#dollars', '/api/banner $.cents', '?'], ['#later', '/api/promo $.headline', '?'],
      ['#alerts', '/api/counters $.alerts', '?'], ['#zero', 'none', '?'], ['#twins', '/api/twins $.first', '?'],
      ['#visits', '/api/a $.visits', '?'], ['#visits2', '/api/a $.visits', '?'],
      ['#split', '/api/variant $.price', '?'], ['#split2', '/api/variant $.price', '?'], ['#variant', '/api/variant $.price', 'Pick blue'], ['#static', 'html', 'load'],
    ],
  },
  {
    name: 'coincidences', url: '/coincidence.html', group: 'fixtures',
    run: async (page) => {
      for (const step of ['literal', 'worked', 'counter', 'two', 'race', 'negative', 'stream', 'piped', 'buffer']) await page.evaluate((s) => (window as any).steps[s](), step);
      for (let i = 0; i < 2; i++) await page.click('#more');
      for (let i = 0; i < 3; i++) await page.click('#plus');
    },
    labels: [
      ['#saved', 'none', '?'], ['#kept', 'none', '?'], ['#returns', 'none', '?'], ['#packed', 'none', '?'],
      ['#unread', '/api/cart $.unread', '?'], ['#basket', '/api/cart $.lines.length', '?'],
      ['#shop', '/api/shop $.name', '?'], ['#tags', ['/api/shop $.tags[0]', '/api/shop $.tags[1]'], '?'], ['#more', 'none', 'Count is 1'], ['#amount', 'none', '+'],
      ['#full', ['/api/person $.firstName', '/api/person $.lastName'], '?'], ['#found', ['/api/person $.hits', '/api/person $.query'], '?'],
      ['#first', '/api/parcel/1 $.status', '?'], ['#second', '/api/parcel/2 $.status', '?'],
      ['#refund', '/api/ledger $.refund', '?'], ['#growth', '/api/ledger $.growth', '?'],
      ...['stream', 'piped', 'buffer', 'bytes', 'blob'].map((id): Label => [`#${id}`, '/api/streamed $.words', '?']),
    ],
  },
  {
    name: 'every kind of source', url: '/sources.html', group: 'fixtures',
    storage: { profile: '{"first":"Noor","visits":4}', theme: 'ocean blue' },
    run: async (page) => {
      for (const id of ['xhr', 'xhrjson', 'textparse', 'hard', 'pic']) await page.click(`#${id}`);
      await page.locator('#who').pressSequentially('Hamza');
      await shown(page, '#textparse-out', 'Betty'); await shown(page, '#xhr-out', 'Betty'); await shown(page, '#xhrjson-out', 'Stoke');
      await page.waitForFunction(() => document.querySelector<HTMLImageElement>('#photo')!.src && document.querySelector('#missing')!.textContent);
    },
    labels: [
      ['#heading', 'html', 'load'], ['#ssr', ['embedded $.props.city', 'html'], 'load'], ['#embedded', 'embedded $.banner', 'load'],
      ['#rows b', 'none', 'load'], ['#rows em', 'html', 'load'],
      ['#xhr-out', '/api/teapot $.title', 'XHR'], ['#xhrjson-out', '/api/teapot $.maker', 'XHR json'], ['#textparse-out', '/api/teapot $.title', 'Text'],
      ['#photo', '/api/teapot $.image', 'Picture'], ['#logo', 'html', 'load'],
      ['#hard-out', 'none', 'Hard-coded'], ['#sum-out', 'none', 'Hard-coded'],
      ['#greeting', 'storage:local:profile', 'load'], ['#theme', 'storage:local:theme', 'load'],
      ['#who', 'input:Your name', 'Your name'], ['#mirror', 'input:Your name', 'Your name'], ['#city', 'html', 'load'], ['#missing', 'none', 'load'],
    ],
  },
  {
    name: 'orders (React)', url: '/bench/orders/index.html', group: 'fresh',
    run: async (page) => {
      await page.click('#sort');
      await page.click('#A-1041 button');
      await shown(page, '#carrier', 'Royal Mail');
    },
    labels: [
      ['h1', 'none', 'load'], ['#paging', ['/api/bench/orders $.page', '/api/bench/orders $.pages'], 'load'], ['#total', '/api/bench/orders $.total', 'load'], ['#sum', 'none', 'load'], ['#sort', 'none', 'load'],
      ...['A-1042', 'A-1041', 'A-1040'].flatMap((id, i): Label[] => {
        const at = `/api/bench/orders $.orders[${i}]`;
        return [[`#${id} .id`, `${at}.id`, 'load'], [`#${id} .customer`, [`${at}.customer.name`, `${at}.customer.city`], 'load'], [`#${id} .placed`, `${at}.placed`, 'load'],
          [`#${id} .status`, [`${at}.status`, 'none'], 'load'], [`#${id} .items`, `${at}.items`, 'load'], [`#${id} .amount`, `${at}.amount`, 'load']];
      }),
      ...([['h2', 'id'], ['#carrier', 'carrier'], ['#tracking', 'tracking'], ['#email', 'email'], ['#discount', 'discount'],
        ['aside li:nth-child(1) b', 'lines[0].name'], ['aside li:nth-child(1) i', 'lines[0].qty'], ['aside li:nth-child(2) b', 'lines[1].name'], ['aside li:nth-child(2) i', 'lines[1].qty']] as const)
        .map(([s, f]): Label => [s, `/api/bench/orders/A-1041 $.${f}`, 'A-1041']),
      ['#note', 'none', 'A-1041'], ['#due', 'none', 'A-1041'],
    ],
  },
  {
    name: 'library search (Vue)', url: '/bench/library/index.html', group: 'fresh', storage: { 'last-search': 'copper mines', prefs: '{"branch":"Harbour Street"}' },
    run: async (page) => { await page.locator('#q').pressSequentially('salt', { delay: 80 }); await page.waitForTimeout(250); },
    labels: [
      ['h1', 'none', 'load'], ['#last', 'storage:local:last-search', 'load'], ['#branch', 'storage:local:prefs', 'load'], ['#q', 'input:Search the shelves', 'Search the shelves'], ['#echo', 'input:Search the shelves', 'Search the shelves'],
      ['#shelf', ['/api/bench/shelf $.shelf', '/api/bench/shelf $.floor'], 'load'], ['#opens', '/api/bench/shelf $.opens', 'load'],
      ['#found', '/api/bench/books $.found', 'Search the shelves'], ['#available', 'none', 'Search the shelves'],
      ...[0, 1, 2].flatMap((i): Label[] => ([['h3', 'title'], ['.author', 'author'], ['.year', 'year'], ['.rating', 'rating'], ['.blurb', 'blurb'], ['.copies', 'copies']] as const)
        .map(([s, f]) => [`#b${i + 1} ${s}`, i === 1 && f === 'copies' ? ['/api/bench/books $.books[1].copies', 'none'] : `/api/bench/books $.books[${i}].${f}`, 'Search the shelves'])),
    ],
  },
  {
    name: 'weather board (axios, polling)', url: '/bench/weather/index.html', group: 'fresh',
    run: async (page) => { await shown(page, '#temp', '21.4'); await page.click('#more'); await page.click('#airbtn'); await shown(page, '#level', 'moderate'); await page.waitForTimeout(250); },
    labels: [
      ['h1', 'html', 'load'], ['#tagline', 'html', 'load'],
      ...([['#place', 'station.name'], ['#height', 'station.elevation'], ['#icon', 'now.icon'], ['#temp', 'now.temp'], ['#feels', 'now.feels'], ['#fahrenheit', 'now.temp'], ['#humidity', 'now.humidity'],
        ['#wind', 'now.wind'], ['#rain', 'now.rain'], ['#sky', 'now.sky']] as const).map(([s, f]): Label => [s, `/api/bench/weather $.${f}`, 'timer']),
      ['#advice', ['/api/bench/weather $.now.rain', 'none'], 'timer'], ['#foot', ['/api/bench/weather $.observed', 'embedded $.region'], 'timer'],
      ...[0, 1, 2].flatMap((i): Label[] => ([['b', 'day'], ['i', 'high'], ['u', 'low']] as const).map(([s, f]) => [`#days li:nth-child(${i + 1}) ${s}`, `/api/bench/weather $.days[${i}].${f}`, 'Three days'])),
      ['#index', '/api/bench/air $.index', 'Check the air'], ['#level', '/api/bench/air $.level', 'Check the air'], ['#main', '/api/bench/air $.pollutant', 'Check the air'],
    ],
  },
  {
    name: 'profile (Svelte)', url: '/bench/profile/index.html', group: 'fresh',
    run: async (page) => { await page.click('#edit'); await page.locator('#name').pressSequentially('!'); await page.click('#count'); await shown(page, '#visits', '1'); },
    labels: [
      ...([['#avatar', 'avatar'], ['h1', 'name'], ['#handle', 'handle'], ['#bio', 'bio'], ['#joined', 'joined'], ['#followers', 'followers'], ['#plan', 'plan.name'], ['#seats', 'plan.seats'], ['#used', 'plan.used']] as const)
        .map(([s, f]): Label => [s, `/api/bench/me $.${f}`, 'load']),
      ['#edit', 'none', 'load'], ['#visits', 'none', 'Count'], ['#name', 'input:Display name', 'Display name'], ['#greeting', 'input:Display name', 'Display name'],
      ['#renews', '/api/bench/me $.plan.renews', 'Edit profile'], ['#help', 'none', 'Edit profile'],
      ...[0, 1, 2].flatMap((i): Label[] => ([['b', 'no'], ['i', 'due'], ['span', 'paid']] as const).map(([s, f]) => [`li:nth-child(${i + 1}) ${s}`, f === 'paid' ? [`/api/bench/invoices $[${i}].paid`, 'none'] : `/api/bench/invoices $[${i}].${f}`, 'load'])),
      // A sum over the unpaid invoices, and there is one.
      ['#owed', ['/api/bench/invoices $[2].due', 'none'], 'load'],
    ],
  },
];

![A shop page shows a price of $0.00. Alt-clicking the price opens a panel: written by showThread(), value from thread-indigo.json, price: 0. The data is corrected and the page shows $5.25.](https://raw.githubusercontent.com/mazizbahoo/because/main/docs/because.gif)

# Because

**Click anything on a web page. It tells you why it's there.**

Alt-click a price, a name or a picture and a panel shows the code that wrote it, the field it came from, the request that fetched that field, and the click that started it all. [Try it on a shop with four bugs](https://mazizbahoo.github.io/because/).

## Try it on your own page

**As a script.** Put it before every other script on the page:

```html
<script src="https://unpkg.com/because-why"></script>
```

**With Vite.** Run `npm install --save-dev because-why`, then add the plugin to `vite.config.js`. It works on the development server only, so nothing is added to your production build:

```js
import because from 'because-why/vite';

export default defineConfig({
  plugins: [react(), because()],
});
```

**With Next.js, SvelteKit, Angular and others.** Copy `node_modules/because-why/dist/because.js` to your folder of static files (`public/` or `static/`). Then put `<script src="/because.js"></script>` first in the `<head>` of your layout, `src/app.html` or `index.html`. Take it out again before you publish.

**As a Chrome extension.** [Download it](https://mazizbahoo.github.io/because/because-extension.zip) and unzip it. Open `chrome://extensions`, turn on Developer mode, choose “Load unpacked” and pick the folder. It does nothing until you turn it on for a site.

**From Playwright or a coding agent.** Run `npm install --save-dev because-why playwright`. `page` is an ordinary Playwright page:

```js
import { asText, install, why } from 'because-why/playwright';

await install(page); // before goto
await page.goto('http://localhost:5173');
await page.getByLabel('Indigo').check();
console.log(asText(await why(page, '#thread-price'), page.url()));
```

```
Why `$0.00` is on the page, traced by Because.
Element: `#thread-price`

- Written by `showThread()` at `/shop.js:24` (confirmed)
- Value came from `/data/thread-indigo.json`, field `price: 0` (confirmed)
- Requested by `getJSON()` at `/shop.js:3`, called by `chooseColour()` at `/shop.js:18` (confirmed)
- Started when you changed “Indigo” (confirmed)
```

“Copy for AI” in the panel copies the same text. [`skill/because`](skill/because/SKILL.md) teaches a coding agent to ask the page before it guesses. It comes with the npm package. For Claude Code, copy the folder `node_modules/because-why/skill/because` to `.claude/skills/`.

### Keys

| | |
| --- | --- |
| <kbd>Alt</kbd> + move | outlines what you would ask about (<kbd>Option</kbd> on a Mac) |
| <kbd>Alt</kbd> + click, or press and hold on a phone | opens the panel |
| <kbd>↑</kbd> <kbd>↓</kbd> | walks through the links of the chain |
| <kbd>Enter</kbd> | opens a link of the chain: the JSON around the field, or the lines of code that led there |
| <kbd>Esc</kbd> | closes the panel |

From the console, use `__because.open('#price')`, `await __because.explain('#price')` and `__because.uninstall()`.

## How it works

```
 you click “Indigo”
        │  the event is remembered while its handlers run
        ▼
 fetch('/data/thread-indigo.json')
        │  every field of the answer is remembered: price: 0
        ▼
 price.textContent = '$0.00'
        │  the write is remembered, with its line of code
        ▼
 you Alt-click it, and Because follows the links back
```

Because replaces the browser functions that pages use to fetch data and to write to the page. Each replacement calls the original and makes a note. When you ask about an element, Because looks for a field whose value fits the text, allowing for formats such as `$1,299.50` for `129950` cents or “Dec 23, 2026” for `2026-12-23`. Then it checks whether that response was being handled when the text was written.

- **Confirmed** (a solid line) means that the text was written while this response was being handled, and that nothing else Because knows of says the same.
- **Likely** (a dashed line) means that the value fits, but it was written later, or other fields hold the same value. This is common in React and Vue. Then it takes the newest answer, or the one whose other fields are next to the element.
- If it can't tell several fields apart, or a field and a text in your code, it lists them and picks none. If nothing fits, it names the line of code that wrote the text.

A “confirmed” field can still be a coincidence. If someone searches for “lamp”, the page repeats the word and the server sends it back, Because names the server's copy.

It works with plain JavaScript, React, Vue, Svelte, jQuery and axios, and reads source maps. The script is <!-- numbers:size -->25 kB gzipped<!-- /numbers --> and has no dependencies. Nothing leaves your browser. The only thing Because fetches is your page's own scripts and source maps, when you ask about an element. Values that look like passwords or tokens are hidden in the panel and in copied text.

## How often it is right

<!-- numbers:accuracy -->
|  | Elements | Right | Wrong | Said it didn’t know |
| --- | ---: | ---: | ---: | ---: |
| Has a source | 197 | 185 of 197 (93%) | 4 | 8 |
| Has no source | 26 | 25 of 26 (96%) | 1 |  |
| What started it | 194 | 192 of 194 (98%) | 0 | 2 |
<!-- /numbers -->

<!-- numbers:sentence -->On 223 labelled elements across 12 pages, it said “confirmed” 129 times and was wrong 0 times. It said “likely” 70 times and was wrong 5 times.<!-- /numbers -->

These are small pages, and most of them shaped the code. <!-- numbers:first -->On the four pages written after Because worked, the first run got 81 of 100 sources right, and 4 “confirmed” answers were marked wrong.<!-- /numbers --> [`bench/`](bench/README.md) has the labels, the first results, every kind of mistake it still makes, and what it costs: a few microseconds for each write to the page.

## Limits

- It uses details of Chrome's stack traces, so use Chrome, Edge or another Chromium browser.
- It can't explain what was written before it started. Load it first.
- It doesn't follow WebSockets, server-sent events, workers, form posts, canvas, closed shadow roots or frames from another site.
- It doesn't take calculations apart. A total of five fields is reported as worked out in the code. If the total happens to equal another field, that field is named.
- When a link loads the next page's code first, as SvelteKit, Next.js and lazy routes in Vue Router do, it loses sight of the click and says so.
- It stops at the response. It can't see your server, and that includes React server components.
- It remembers the last 200 responses, up to 1 MB each.
- A promise from `fetch` settles one microtask later than usual. Otherwise the tests compare a page with and without Because and find [no difference](tests/e2e/transparency.spec.ts). It is still a tool for development, so don't ship it.

## Related work

- The [Whyline](https://faculty.washington.edu/ajko/papers/Ko2008JavaWhyline.pdf) by Amy J. Ko and Brad Myers at Carnegie Mellon let people ask programs “why did” and “why didn't” questions in 2004. The idea is theirs.
- [DOM2API](https://github.com/Calvin1989/dom2api) is a Chrome extension that goes from an element to its API response and JSON path, and from a field back to every element that shows it. It also mocks responses and handles GraphQL. It looks for matching values. Because also records which code wrote the element and what started the request.
- [react-sourcetrace](https://github.com/microsoft/react-sourcetrace) by Microsoft goes from an element to the JSX that rendered it. Use it when the question is “which component?” and the data doesn't matter.
- [Cyberbrain](https://github.com/laike9m/Cyberbrain) shows where the value of a Python variable came from.

## Contributing

A page where Because is wrong is the most useful thing you can send, above all if it said “confirmed”. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to turn one into a test.

MIT licence, © 2026 Muhammad Aziz Bahoo

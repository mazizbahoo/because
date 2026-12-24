# Contributing

## Report a wrong answer

The worst bug this project can have is a wrong answer marked “confirmed”. To report any wrong answer, send:

1. The text from “Copy for AI” in the panel. Remove anything private.
2. Where the value really comes from.
3. The page, or the few lines of code that write the value.

## Work on the code

You need Node 22 or later to work on it.

```bash
npm ci
npx playwright install chromium
npm run build
npm test                  # types and unit tests
npm run test:e2e          # in a real browser
npm run bench:accuracy    # fails on any wrong "confirmed"
npm run size              # fails above 25 kB gzipped
```

`npm run build` puts the script, the extension and the website in `dist/`. The end-to-end tests use that build, so run it again after each change.

| Where | What |
| --- | --- |
| `src/context.ts` | which event, timer or response the running code belongs to |
| `src/network.ts`, `src/local.ts`, `src/pagedata.ts` | what the page received or stored |
| `src/sinks.ts` | what the page wrote |
| `src/values.ts` | whether a shown text can come from a value |
| `src/explain.ts` | which field to name, and how sure to be |
| `src/panel.ts`, `src/copy.ts` | how the answer is shown |

## Rules

- A page must not be able to tell that Because is there. `tests/e2e/transparency.spec.ts` compares pages with and without it. If you patch another function, add it there.
- An error inside Because must never reach the page.
- “Confirmed” is for links that were seen. If you are in doubt, use “likely”, or say nothing.
- Start with a test that fails.
- No new runtime dependencies, and nothing that sends data anywhere.

After changing how answers are chosen, run `npm run bench` and `npm run numbers`, so that the published numbers stay true. `node scripts/gif.mjs` makes the GIF again and needs ffmpeg.

# Benchmarks

```bash
npm ci
npm run build
npm run bench     # about 20 seconds
npm run numbers   # writes the results into this file and the README
```

## Accuracy

`accuracy/labels.ts` lists elements on 12 pages, with the place each value really comes from and what started it. The labels were written by reading the source code of the pages. Eight of the pages are also used by the tests. The other four (`accuracy/apps/`, in React, Vue, Svelte and plain JavaScript with axios) were written for this benchmark after Because was working.

<!-- numbers:accuracy -->
|  | Elements | Right | Wrong | Said it didn’t know |
| --- | ---: | ---: | ---: | ---: |
| Has a source | 197 | 185 of 197 (93%) | 4 | 8 |
| Has no source | 26 | 25 of 26 (96%) | 1 |  |
| What started it | 194 | 192 of 194 (98%) | 0 | 2 |
<!-- /numbers -->

An answer is right when it names the exact field of the exact response, storage key, input or HTML. Naming the right request but the wrong field is wrong. “Said it didn’t know” means that it named nothing, or listed several equal candidates. For an element without a source, such as a heading or a sum over several fields, the right answer is to name no data.

<!-- numbers:confidence -->
| Because said | Answers | Wrong |
| --- | ---: | ---: |
| confirmed | 129 | 0 |
| likely | 70 | 5 |
<!-- /numbers -->

`npm run bench:accuracy` fails when any “confirmed” answer is wrong, or when fewer than 90% of the elements with a source are right.

### How the four new pages went the first time

The first run was worse, and the pages showed real mistakes, which were then fixed. So these pages are no longer unseen, and the numbers above are probably kinder than your app will be.

<!-- numbers:groups -->
| Elements with a source | Total | Right | Wrong | Wrong and “confirmed” |
| --- | ---: | ---: | ---: | ---: |
| The four new pages, first run | 100 | 81 | 6 | 4 |
| The four new pages, now | 102 | 96 | 1 | 0 |
| The test fixtures, now | 95 | 89 | 3 | 0 |
<!-- /numbers -->

After the first run, nine labels were widened to accept a second answer. Seven are words written in the code but picked by a field, such as `paid ? 'Paid' : 'Open'`, where the line of code is as right as the field. One is a sentence of the same kind that had been labelled the other way round. One is a sum over the unpaid invoices, where only one invoice was unpaid. All four wrong “confirmed” answers of the first run were among these, so that column went to 0 because the labels were too narrow, not because the code changed. The other improvements came from fixes in Because.

### A review that tried to fool it

Later, a reviewer who knew only the README wrote small pages to trick it and got four wrong “confirmed” answers. In one, the code wrote `'Saved'` while handling a response whose `state` was also `"Saved"`. The same traps are now the page “coincidences” in the benchmark. Since then, a text that also stands in the code is never confirmed as data, and a number of one or two digits is only confirmed when the page names its field.

### What it still gets wrong

- **Two responses, drawn together later.** When `a.visits` and `b.orders` are both 37 and the page writes the text after the second one arrives, Because names the second. It says “likely” and notes the other field.
- **A short number that a calculation happens to hit.** Two of four things done is 50%, and the same response has a discount of 0.5. Because names the discount, and says “likely”.
- **A search word that the server repeats.** The page shows what was typed, and the response holds the same word. Because names the response.
- **A calculation from one field.** 21.37 °C shown as 70 °F is reported as “worked out in the code”, without the field.
- **A calculation that happens to equal another field** can be named as that field. If the page adds up 12 + 25 while handling a response that has a field with 37, nothing in the text shows the difference.
- **Words picked by a field, in a production build of React.** It says nothing, because React's production build doesn't say which line wrote a text.

## Overhead

<!-- numbers:overhead -->
| 10,000 times | Without | With | Added to each |
| --- | ---: | ---: | ---: |
| textContent on 1,000 elements, 10 times each | 12.5 ms | 71.5 ms | 5.9 µs |
| create an element, set its text, append it | 33.1 ms | 116.4 ms | 8.3 µs |
| innerHTML with three elements | 100.3 ms | 173.6 ms | 7.3 µs |
| setAttribute | 7.6 ms | 73.8 ms | 6.6 µs |
| no writes, 10,000 reads of textContent | 0.7 ms | 0.7 ms | 0 µs |

Median of 12 rounds in Chromium 159.0.8154.112 on 4 × Intel(R) Xeon(R) Processor @ 2.10GHz.
<!-- /numbers -->

Each write costs a few microseconds more, most of it for taking a stack trace. Reading the page costs nothing. A page that changes 1,000 elements at once takes a few milliseconds longer. Run Because while you develop, not on your production site.

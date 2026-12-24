---
name: because
description: Use when a web page shows a wrong, missing or stale value (such as "$0.00", "undefined", "NaN", an old count or the wrong image) and the cause isn't obvious from the code. Finds which code wrote it, which response field it came from, which request fetched that and what started it, by asking the running page.
---

# Because: ask the page why it shows something

Reading code tells you what could have written a value. Because records what did. Run it before you guess at the cause of a wrong value in a web page.

Use it when:

- a value on the page is wrong, missing, stale or `undefined`
- you don't know whether the server or the page made the mistake
- several places could have written the same element

Don't use it for layout and styling problems, for canvas, or when the page can't run.

## Steps

1. Start the app the way the project starts it. Use the development server, because it has source maps.
2. Install the two packages where the project keeps its development tools. If Playwright is already there, leave it as it is.

   ```bash
   npm install --save-dev because-why playwright
   ```

3. Save this as `why.mjs` in the project. It opens the page, repeats the clicks that lead to the problem and explains one element.

   ```js
   // why.mjs: node why.mjs URL SELECTOR [SELECTOR TO CLICK FIRST ...]
   import { chromium } from 'playwright';
   import { asText, install, why } from 'because-why/playwright';

   const [url, selector, ...clicks] = process.argv.slice(2);
   const browser = await chromium.launch();
   const page = await browser.newPage();
   await install(page); // before goto, so that nothing is missed
   await page.goto(url);
   for (const target of clicks) await page.click(target);
   await page.waitForLoadState('networkidle');
   console.log(asText(await why(page, selector), page.url()));
   await browser.close();
   ```

4. Run it with the address, the element with the wrong value and the clicks that lead there:

   ```bash
   node why.mjs http://localhost:5173/product/7 "#price" "text=Blue"
   ```

5. Read the answer, fix the cause, run it again, then delete `why.mjs`.

In a Playwright test, call `await install(page)` before `page.goto()` and `await why(page, '#price')` where the value is wrong. `why()` returns an object with `text`, `write`, `source`, `requests`, `trigger`, `alternatives` and `notes`.

## Reading the answer

```
- Written by `showPrice()` at `/src/product.js:42` (confirmed)
- Value came from `/api/product/7`, field `price: 0` (confirmed)
- Requested by `loadVariant()` at `/src/product.js:18` (confirmed)
- Started when you clicked “Blue” (confirmed)
```

Compare the field with what the page shows:

- **The field is already wrong** (`price: 0`): the page is fine. Look at the server, or at the arguments of the request.
- **The field is right and the page is wrong**: the mistake is between the response and the function named in "Written by".
- **The request is the wrong one** (an old id, a slower request that finished last): look at the function named in "Requested by".

How sure each link is:

- **confirmed**: the text was written while that response was being handled, and nothing else holds the same value. Rely on it, unless the code you read says otherwise.
- **likely**: the value matches one field, but the link itself wasn't seen. This is usual for text that React and Vue write. Open the named code and check before you change it.
- **It could be any of these**: several fields hold the same value, or a field and a text in the code. Don't pick one. Read the code, or change the data so that the values differ, and run it again.
- **I can't see where this value came from**: take it as it is. The value may be computed from several fields, or come from a WebSocket. It isn't proof that the code made it up.
- **Because started after this page had loaded**: call `install(page)` before `page.goto()`.

Tell the person which links were likely, not only the conclusion.

import { collect, type Leaf } from './leaves';
import { nativeJSONParse, quietly } from './natives';

/** Data the server put inside the page: `__NEXT_DATA__` and other JSON script elements. */
export function collectPageData(): Leaf[] {
  const leaves: Leaf[] = [];
  for (const script of document.querySelectorAll('script[type="application/json"]')) {
    quietly(() => {
      const from = script.id ? `#${script.id}` : 'a JSON script element';
      leaves.push(...collect({ kind: 'html', from }, nativeJSONParse(script.textContent ?? '')).leaves);
    });
    if (leaves.length > 20_000) break;
  }
  return leaves;
}

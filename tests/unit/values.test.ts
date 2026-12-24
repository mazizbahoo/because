import { describe, expect, test } from 'vitest';
import { matchValue } from '../../src/values';

const hit = (shown: string, raw: unknown) => matchValue(shown, raw);
const via = (shown: string, raw: unknown) => matchValue(shown, raw)?.transform;

describe('strings', () => {
  test('exact match has no transform', () => expect(hit('Blue mug', 'Blue mug')).toEqual({}));
  test('surrounding and repeated whitespace is ignored', () => expect(hit('  Blue\n  mug ', 'Blue mug')).toEqual({}));
  test('case change is named', () => expect(via('BLUE MUG', 'Blue mug')).toBe('letter case changed'));
  test('a string inside longer text is named', () => expect(via('Hello, Ayesha!', 'Ayesha')).toBe('inside longer text'));
  test('short strings are not searched for inside text', () => expect(hit('Go on', 'on')).toBeNull());
  test('part of a word is not a match', () => expect(hit('All categories', 'cat')).toBeNull());
  test('scripts without word spaces may match inside text', () => expect(hit('你好小明先生', '小明先')).not.toBeNull());
  test('text cut short with an ellipsis is named', () => {
    expect(via('A salt merchant follows a…', 'A salt merchant follows a caravan')).toBe('cut short');
    expect(via('“A salt merchant follows...”', 'A salt merchant follows a caravan')).toBe('cut short');
    expect(hit('A salt merchant follows a…', 'A salt merchant rests')).toBeNull();
    expect(hit('A salt…', 'A salt merchant')).toBeNull();
  });
  test('different text does not match', () => expect(hit('Red mug', 'Blue mug')).toBeNull());
  test('empty strings never match', () => expect(hit('', '')).toBeNull());
});

describe('numbers', () => {
  test('plain', () => expect(hit('42', 42)).toEqual({}));
  test('grouping and currency', () => expect(hit('$1,299.50', 1299.5)).toEqual({}));
  test('fixed decimals', () => expect(hit('$0.00', 0)).toEqual({}));
  test('inside a phrase', () => expect(hit('3 left', 3)).toEqual({}));
  test('European grouping', () => expect(hit('1.299,50 €', 1299.5)).toEqual({}));
  test('Indian grouping', () => expect(hit('₹1,29,950', 129950)).toEqual({}));
  test('narrow no-break space grouping', () => expect(hit('1\u202f299,50 €', 1299.5)).toEqual({}));
  test('Arabic-Indic digits', () => expect(hit('٤٢', 42)).toEqual({}));
  test('negative', () => expect(hit('−5.25', -5.25)).toEqual({}));
  test('sign must agree', () => expect(hit('-5', 5)).toBeNull());
  test('a range dash is not a minus sign', () => expect(hit('10-20', 20)).toEqual({}));
  test('cents', () => expect(via('$1299.50', 129950)).toBe('cents ÷ 100'));
  test('whole currency units from cents need a currency sign', () => {
    expect(via('$12', 1200)).toBe('cents ÷ 100');
    expect(hit('12', 1200)).toBeNull();
  });
  test('percent of a fraction', () => expect(via('12.5%', 0.125)).toBe('fraction × 100 as percent'));
  test('percent rounds to the shown decimals', () => {
    expect(via('13%', 0.1295)).toBe('fraction × 100 as percent');
    expect(hit('12%', 0.1295)).toBeNull();
  });
  test('percent that is already a percent', () => expect(hit('15%', 15)).toEqual({}));
  test('rounding is named', () => expect(via('4.57', 4.5678)).toBe('rounded to 2 decimals'));
  test('rounding to a whole number', () => expect(via('5', 4.5678)).toBe('rounded to a whole number'));
  test('numeric strings count as numbers', () => expect(hit('$19.99', '19.99')).toEqual({}));
  test('digits inside a larger number do not match', () => expect(hit('1299', 12)).toBeNull());
  test('digits glued to letters do not match', () => expect(hit('SKU42B', 42)).toBeNull());
  test('a separate m is metres, a glued k or a word after it is a larger number', () => {
    expect(hit('1,605 m above the sea', 1605)).toEqual({});
    expect(hit('12 m', 12)).toEqual({});
    expect(hit('1.2k', 1.2)).toBeNull();
    expect(hit('3 k', 3)).toBeNull();
    expect(hit('1.2M', 1.2)).toBeNull();
  });
  test('non-finite numbers never match', () => expect(hit('NaN', NaN)).toBeNull());
});

describe('dates', () => {
  const iso = '2026-12-24T17:30:00Z';
  test('long format', () => expect(via('December 24, 2026', iso)).toBe('date formatted'));
  test('short month', () => expect(via('Dec 24', iso)).toBe('date formatted'));
  test('inside text', () => expect(via('Ships Dec 24, 2026', iso)).toBe('date formatted'));
  test('page locale', () => expect(matchValue('24. Dezember 2026', iso, ['de-DE'])?.transform).toBe('date formatted'));
  test('date part of the ISO string', () => expect(via('2026-12-24', iso)).toBe('date formatted'));
  test('another day does not match', () => expect(hit('December 25, 2026', iso)).toBeNull());
});

describe('other raw values', () => {
  test('booleans match only as whole text', () => {
    expect(hit('true', true)).toEqual({});
    expect(hit('It is true', true)).toBeNull();
  });
  test('null shown as text', () => expect(hit('null', null)).toEqual({}));
  test('objects never match', () => expect(hit('[object Object]', {})).toBeNull());
});

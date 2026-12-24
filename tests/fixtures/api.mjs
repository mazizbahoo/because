const huge = JSON.stringify({
  label: 'Everything we sell',
  rows: Array.from({ length: 50_000 }, (_, i) => ({ id: i, text: `row number ${i} ${'x'.repeat(70)}` })),
});

// Data served under /api by the fixture server. Every entry is JSON unless it is a function.
export const api = {
  '/api/product/7': { id: 7, price: 0, name: 'Blue mug' },
  '/api/stock/7': { left: 3 },
  '/api/broken': '{"a":',
  '/api/teapot': { title: 'Brown Betty', maker: 'Stoke Pottery', image: '/fixtures/red.svg', price: 24 },
  '/api/huge': huge,
  '/api/mugs': {
    total: 4,
    items: [
      { id: 101, name: 'Blue mug', price: 1250, stock: 6 },
      { id: 102, name: 'Red mug', price: 1250, stock: 0 },
      { id: 103, name: 'Green mug', price: 1875, stock: 14 },
    ],
  },
  '/api/mug/102': { id: 102, name: 'Red mug', price: 1250, colour: 'Post box red' },
  '/api/variant': (q) => ({ colour: q.get('colour'), price: { blue: 18.5, red: 21.25 }[q.get('colour')], sku: `MUG-${q.get('colour')}` }),
  '/api/banner': { headline: 'Kiln sale', cents: 4250 },
  '/api/promo': { headline: 'Kiln sale', ends: '2026-12-31T00:00:00Z' },
  '/api/counters': { alerts: 0, drafts: 0 },
  '/api/twins': { first: 'Same words', second: 'Same words' },
  '/api/a': { visits: 37 },
  '/api/b': { orders: 37, note: 'second' },
  '/api/plan': { name: 'Studio', used: 0.6 },
  '/api/shelf': { shelf: 'F-12', floor: 2 },
  '/api/week': { days: [{ day: 'Thursday', high: 23, low: 9 }, { day: 'Friday', high: 23, low: 7 }, { day: 'Saturday', high: 18, low: 7 }] },
  '/api/user': { name: 'Ayesha', cents: 129950 },
  '/api/saved': { id: 9, state: 'Saved', plan: 'Unknown', name: null },
  '/api/cart': { seats: 4, discount: 0.5, minDays: 14, unread: 3, lines: [{ sku: 'A', done: true }, { sku: 'B', done: false }, { sku: 'C', done: true }, { sku: 'D', done: false }] },
  '/api/shop': { name: 'Desk lamps', tags: ['brass', 'reading'] },
  '/api/person': { firstName: 'Ada', lastName: 'Marsh', query: 'Lamp', hits: 31 },
  '/api/parcel/1': { status: 'On its way', id: 1 },
  '/api/parcel/2': { status: 'On its way', id: 2 },
  '/api/login': { password: 'hunter22', key: 'sk_live_abc123456789', link: 'https://shop.test/reset?token=abcdef123&step=2' },
  '/api/ledger': { refund: 12950, growth: -0.071 },
  '/api/streamed': { words: 'Read in pieces' },
};

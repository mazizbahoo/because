// Data for the four pages that exist only for this benchmark.
const books = [
  { id: 'b1', title: 'The Salt Road', author: 'Imran Qadir', year: 1998, rating: 4.5, copies: 3, blurb: 'A salt merchant follows a caravan from Khewra to Kashgar and finds that the map he bought was drawn by someone who never made the journey.' },
  { id: 'b2', title: 'Salt and Copper', author: 'Lena Voss', year: 2011, rating: 3.8, copies: 0, blurb: 'Two sisters inherit a kitchen.' },
  { id: 'b3', title: 'Before the Salt', author: 'Imran Qadir', year: 2004, rating: 4.1, copies: 1, blurb: 'The first book in time and the last to be written.' },
];

export const benchApi = {
  '/api/bench/orders': {
    page: 1, pages: 6, total: 58,
    orders: [
      { id: 'A-1042', customer: { name: 'Noor Traders', city: 'Multan' }, placed: '2026-03-04T09:12:00Z', status: 'shipped', items: 3, amount: 14300 },
      { id: 'A-1041', customer: { name: 'Hale & Sons', city: 'Leeds' }, placed: '2026-03-03T16:40:00Z', status: 'pending', items: 1, amount: 4900 },
      { id: 'A-1040', customer: { name: 'Studio Vik', city: 'Bergen' }, placed: '2026-02-27T08:05:00Z', status: 'delivered', items: 1, amount: 128950 },
    ],
  },
  '/api/bench/orders/A-1041': {
    id: 'A-1041', carrier: 'Royal Mail', tracking: 'RM 4417 2205 9GB', email: 'orders@hale.example', discount: 0.15, note: null,
    lines: [{ sku: 'KS-01', name: 'Walnut stool', qty: 1, unit: 4900 }, { sku: 'KS-07', name: 'Felt pads', qty: 4, unit: 0 }],
  },
  '/api/bench/books': (q: URLSearchParams) => {
    const word = (q.get('q') ?? '').toLowerCase();
    const found = books.filter((b) => b.title.toLowerCase().includes(word));
    return { query: q.get('q'), found: found.length, books: found };
  },
  '/api/bench/shelf': { shelf: 'F-12', floor: 2, opens: '09:30' },
  '/api/bench/weather': {
    station: { name: 'Quetta Airport', elevation: 1605 }, observed: '2026-01-14T05:30:00Z',
    now: { temp: 21.37, feels: 19.6, humidity: 0.42, wind: 12, rain: 0, sky: 'Broken clouds', icon: '/fixtures/red.svg' },
    days: [{ day: 'Thursday', high: 23, low: 9 }, { day: 'Friday', high: 23, low: 7 }, { day: 'Saturday', high: 18, low: 7 }],
  },
  '/api/bench/air': { index: 57, level: 'moderate', pollutant: 'PM2.5' },
  '/api/bench/me': { name: 'Zara Lindqvist', handle: 'zlind', joined: '2021-11-02', followers: 1284, plan: { name: 'Studio', seats: 5, used: 0.6, renews: '2026-09-01' }, bio: 'Makes paper instruments.', avatar: '/fixtures/logo.svg' },
  '/api/bench/invoices': [{ no: 'INV-0091', due: 7900, paid: true }, { no: 'INV-0088', due: 7900, paid: true }, { no: 'INV-0085', due: 3950, paid: false }],
};

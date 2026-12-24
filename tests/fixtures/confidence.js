const $ = (s) => document.querySelector(s);
const get = async (url) => (await fetch(url)).json();
const el = (tag, text, id) => Object.assign(document.createElement(tag), { textContent: text }, id && { id });

$('#load').onclick = async () => {
  const { items, total } = await get('/api/mugs');
  $('#mugs').replaceChildren(...items.map((m) => {
    const li = document.createElement('li');
    li.append(el('h3', m.name), el('span', `$${(m.price / 100).toFixed(2)}`), el('i', m.stock));
    return li;
  }));
  $('#count').textContent = `${items.length} of ${total}`;
};

// The slower answer wins, which is the bug a person would be looking for.
const pick = async (colour, delay) => { $('#variant').textContent = `£${(await get(`/api/variant?colour=${colour}&delay=${delay}`)).price.toFixed(2)}`; };
$('#cblue').onclick = () => pick('blue', 250);
$('#cred').onclick = () => pick('red', 10);

window.steps = {
  // Writes that happen in a later task, after the response is no longer current.
  async later() {
    const channel = new MessageChannel();
    const afterwards = (run) => { channel.port1.onmessage = run; channel.port2.postMessage(0); };
    const banner = await get('/api/banner');
    await new Promise((r) => afterwards(r));
    $('#headline').textContent = banner.headline;
    $('#dollars').textContent = `$${(banner.cents / 100).toFixed(2)}`;
  },
  async promo() {
    const promo = await get('/api/promo');
    const channel = new MessageChannel();
    await new Promise((r) => { channel.port1.onmessage = r; channel.port2.postMessage(0); });
    $('#later').textContent = promo.headline;
  },
  async counters() {
    const c = await get('/api/counters');
    $('#alerts').textContent = c.alerts;
  },
  // Unrelated to any response: a zero the code made up, long after the counters arrived.
  zero() { $('#zero').textContent = 0; },
  async twins() { $('#twins').textContent = (await get('/api/twins')).first; },
  // Two answers collected first and drawn together: a's value is written while b is current.
  async collected() {
    const state = {};
    Object.assign(state, await get('/api/a'));
    Object.assign(state, await get('/api/b'));
    $('#visits').textContent = `${state.visits} visits`;
  },
  async together() {
    const [a] = await Promise.all([get('/api/a'), get('/api/b?delay=30')]);
    $('#visits2').textContent = `${a.visits} visits`;
  },
  async split() {
    const { price } = await get('/api/variant?colour=blue');
    const [whole, cents] = price.toFixed(2).split('.');
    $('#split').append(el('sup', '£'), el('b', whole, 'whole'), el('sup', `.${cents}`, 'pence'));
    const p = await get('/api/variant?colour=red');
    $('#split2').append('£', document.createTextNode(String(p.price)));
  },
};

// Ordinary code whose text happens to agree with a field it doesn't come from, and data that is read in less usual ways.
const $ = (s) => document.querySelector(s);
const get = async (url) => (await fetch(url)).json();

window.steps = {
  async literal() {
    const answer = await get('/api/saved');
    if (answer.id) $('#saved').textContent = 'Saved';
    $('#kept').textContent = answer.name ?? 'Unknown';
  },
  async worked() {
    const cart = await get('/api/cart');
    $('#returns').textContent = 'Free returns within 14 days';
    $('#packed').textContent = `${Math.round((100 * cart.lines.filter((l) => l.done).length) / cart.lines.length)}% packed`;
    $('#unread').textContent = `${cart.unread} unread`;
    $('#basket').textContent = `${cart.lines.length} items`;
  },
  async counter() {
    const shop = await get('/api/shop');
    $('#shop').textContent = shop.name;
    $('#tags').textContent = shop.tags.join(', ');
  },
  async two() {
    const user = await get('/api/person');
    $('#full').textContent = `${user.firstName} ${user.lastName}`;
    $('#found').textContent = `${user.hits} results for ${user.query}`;
  },
  async race() {
    const [a, b] = await Promise.all([get('/api/parcel/1'), get('/api/parcel/2?delay=30')]);
    $('#first').textContent = a.status;
    $('#second').textContent = b.status;
  },
  async secrets() {
    const s = await get('/api/login');
    $('#secret').textContent = s.password;
    $('#key').textContent = `Key: ${s.key}`;
    $('#reset').textContent = s.link;
  },
  async negative() {
    const s = await get('/api/ledger');
    $('#refund').textContent = `-$${(s.refund / 100).toFixed(2)}`;
    $('#growth').textContent = `down ${(-s.growth * 100).toFixed(1)}%`;
  },
  async stream() {
    const reader = (await fetch('/api/streamed')).body.getReader(), decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    $('#stream').textContent = JSON.parse(text).words;
  },
  async piped() {
    const reader = (await fetch('/api/streamed?piped')).body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    for (let r = await reader.read(); !r.done; r = await reader.read()) text += r.value;
    $('#piped').textContent = JSON.parse(text).words;
  },
  async buffer() {
    $('#buffer').textContent = JSON.parse(new TextDecoder().decode(await (await fetch('/api/streamed?buffer')).arrayBuffer())).words;
    $('#bytes').textContent = JSON.parse(new TextDecoder().decode(await (await fetch('/api/streamed?bytes')).bytes())).words;
    $('#blob').textContent = JSON.parse(await (await (await fetch('/api/streamed?blob')).blob()).text()).words;
  },
};

let count = 0, amount = 0;
$('#more').onclick = () => { $('#more').textContent = `Count is ${++count}`; };
$('#plus').onclick = () => { $('#amount').textContent = ++amount; };

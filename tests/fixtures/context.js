const $ = (s) => document.querySelector(s);
const message = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

$('#field').addEventListener('focus', () => { $('#b').textContent = 'written on focus'; });
document.addEventListener('ready-now', () => { $('#c').textContent = 'written by a custom event'; });
$('#go').addEventListener('click', async () => {
  $('#field').focus();
  $('#a').textContent = 'written after focus';
  document.dispatchEvent(new CustomEvent('ready-now'));
  await message();
  $('#d').textContent = 'written in a later task';
});
$('#hover').addEventListener('mouseover', () => { $('#e').textContent = 'hovered'; });

const inner = $('#host').attachShadow({ mode: 'open' });
inner.innerHTML = '<button>Inside</button><p></p>';
inner.querySelector('button').onclick = () => { inner.querySelector('p').textContent = 'from the shadow'; };

let waiting;
window.steps = {
  // As when axios looks for a cookie after it has opened the request, and a polling timer fires just then.
  openThenTimer: () => $('#go').addEventListener('click', () => {
    const x = new XMLHttpRequest();
    x.open('GET', '/api/user');
    x.onload = () => { $('#a').textContent = JSON.parse(x.responseText).name; };
    waiting = x;
  }),
  poller: () => { const id = setInterval(() => { if (waiting) { clearInterval(id); waiting.send(); } }, 60); },
  debounce: () => { let t; $('#field').addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
    $('#a').textContent = (await (await fetch('/api/user')).json()).name; }, 80); }); },
  poll: () => { let n = 0; const id = setInterval(async () => { if (++n === 3) clearInterval(id); $('#a').textContent = `poll ${(await (await fetch('/api/b')).json()).note}`; }, 60); },
};

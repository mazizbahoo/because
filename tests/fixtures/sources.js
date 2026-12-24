const $ = (s) => document.querySelector(s);
const on = (id, run) => $(`#${id}`).addEventListener('click', run);

on('xhr', () => {
  const x = new XMLHttpRequest();
  x.onload = () => { $('#xhr-out').textContent = JSON.parse(x.responseText).title; };
  x.open('GET', '/api/teapot');
  x.send();
});
on('xhrjson', () => {
  const x = new XMLHttpRequest();
  x.open('GET', '/api/teapot');
  x.responseType = 'json';
  x.addEventListener('load', () => { $('#xhrjson-out').textContent = `Made by ${x.response.maker}`; });
  x.send();
});
on('textparse', async () => {
  const body = await (await fetch('/api/teapot')).text();
  $('#textparse-out').textContent = JSON.parse(body).title;
});
on('partial', async () => { $('#partial-out').innerHTML = await (await fetch('/fixtures/partial.html')).text(); });
on('huge', async () => {
  const data = await (await fetch('/api/huge')).json();
  $('#huge-out').textContent = data.label;
  $('#huge-late').textContent = data.rows[data.rows.length - 1].text;
});
on('hard', () => {
  $('#hard-out').textContent = 'Added to your basket';
  $('#sum-out').textContent = `Total ${17 * 23}`;
});
$('#greeting').textContent = `Welcome back, ${JSON.parse(localStorage.getItem('profile'))?.first}`;
$('#theme').textContent = localStorage.getItem('theme');
$('#session').textContent = sessionStorage.getItem('basket');
$('#who').addEventListener('input', (e) => { $('#mirror').textContent = `Hello ${e.target.value}`; });
$('#embedded').textContent = JSON.parse(document.querySelector('script[type="application/json"]:not([id])').textContent).banner;
on('pic', async () => { $('#photo').src = (await (await fetch('/api/teapot')).json()).image; });
(async () => { const user = await (await fetch('/api/user')).json(); $('#missing').textContent = `Hello, ${user.fullName}`; })();
const row = $('#row').content.cloneNode(true);
row.querySelector('.name').textContent = 'Hand-written row';
$('#rows').append(row);

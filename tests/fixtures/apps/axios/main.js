import axios from 'axios';

const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const root = document.querySelector('#app');
root.innerHTML = '<main><h1>Mugs</h1><ul></ul><section id="detail"><h2></h2><p id="cost"></p><p id="colour"></p></section></main>';

async function loadMugs() {
  const { data } = await axios.get('/api/mugs');
  root.querySelector('ul').innerHTML = data.items
    .map((m) => `<li><button data-id="${m.id}">${m.name}</button> <span class="price">${money(m.price)}</span></li>`)
    .join('');
}
async function pick(id) {
  const { data } = await axios.get(`/api/mug/${id}`);
  root.querySelector('#detail h2').textContent = data.name;
  root.querySelector('#cost').textContent = money(data.price);
  root.querySelector('#colour').textContent = `Glaze: ${data.colour}`;
}
root.addEventListener('click', (e) => { if (e.target.dataset.id) pick(e.target.dataset.id); });
loadMugs();

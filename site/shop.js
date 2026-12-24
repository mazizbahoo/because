// The shop. It has four bugs, one in each part that is marked with "Bug".
const $ = (selector) => document.querySelector(selector);
const getJSON = async (path) => (await fetch(path)).json();
const dollars = (amount) => `$${amount.toFixed(2)}`;

// ---- The greeting ----

async function greetVisitor() {
  const visitor = await getJSON('data/visitor.json');
  // Bug: the data has "first_name".
  $('#greeting').textContent = `Hello, ${visitor.firstName}`;
}

// ---- The thread ----

async function chooseColour(colour) {
  // Bug: not in this file. The price in data/thread-indigo.json is 0.
  const thread = await getJSON(`data/thread-${colour}.json`);
  showThread(thread);
}

function showThread(thread) {
  $('#thread-colour').textContent = `${thread.colour}, ${thread.metres} metres`;
  $('#thread-price').textContent = dollars(thread.price);
  $('#thread-picture').src = thread.photo;
}

document.querySelectorAll('[name=colour]').forEach((option) => {
  option.addEventListener('change', () => chooseColour(option.value));
});

// ---- The other goods ----

async function showGoods() {
  const { goods } = await getJSON('data/goods.json');
  for (const item of goods) {
    const card = $('#item').content.cloneNode(true);
    card.querySelector('li').id = item.id;
    card.querySelector('h3').textContent = item.name;
    card.querySelector('.unit').textContent = item.unit;
    card.querySelector('.price').textContent = dollars(item.price);
    $('#goods').append(card);
  }
}

async function showPhotos() {
  const photos = await getJSON('data/photos.json');
  // Bug: the photos are in alphabetical order and the goods are not.
  for (const [i, img] of document.querySelectorAll('#goods img').entries()) img.src = photos[i];
}

async function showStock() {
  const [today, lastNight] = await Promise.all([getJSON('data/stock-today.json'), getJSON('data/stock-last-night.json')]);
  // Bug: the later one wins, so last night's numbers replace today's.
  const stock = { ...today, ...lastNight };
  for (const [id, left] of Object.entries(stock)) {
    $(`#${id} .left`).textContent = `${left} left`;
    $(`#${id} .sold-out`).hidden = today[id] > 0;
  }
}

// ---- The basket ----

let basket = 0;
$('#add').addEventListener('click', () => {
  basket += 1;
  $('#basket').textContent = basket === 1 ? '1 thing in your basket' : `${basket} things in your basket`;
});

greetVisitor();
chooseColour('madder');
showGoods().then(() => { showPhotos(); showStock(); });

// ---- What the "Fix it" buttons do ----

window.repairs = {
  async greeting() { $('#greeting').textContent = `Hello, ${(await getJSON('data/visitor.json')).first_name}`; },
  async price() { showThread(await getJSON('data/thread-indigo-corrected.json')); },
  async stock() {
    const stock = { ...await getJSON('data/stock-last-night.json'), ...await getJSON('data/stock-today.json') };
    for (const [id, left] of Object.entries(stock)) $(`#${id} .left`).textContent = `${left} left`;
  },
  async picture() {
    const photos = await getJSON('data/photos.json');
    document.querySelectorAll('#goods li').forEach((li) => { li.querySelector('img').src = photos.find((p) => p.includes(li.id)); });
  },
};

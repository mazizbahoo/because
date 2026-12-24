import $ from 'jquery';

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

$('#app').html('<main><h1>Mugs</h1><ul></ul><section id="detail"><h2></h2><p id="cost"></p><p id="colour"></p></section></main>');

function drawRow(mug) {
  const row = $('<li><button></button> <span class="price"></span></li>');
  row.find('button').text(mug.name).on('click', () => pick(mug.id));
  row.find('.price').text(money(mug.price));
  $('ul').append(row);
}
function drawDetail(mug) {
  $('#detail h2').text(mug.name);
  $('#cost').text(money(mug.price));
  $('#colour').text('Glaze: ' + mug.colour);
}
function pick(id) {
  $.getJSON(`/api/mug/${id}`, drawDetail);
}
$.getJSON('/api/mugs', (data) => data.items.forEach(drawRow));

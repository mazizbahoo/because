async function loadVariant() {
  const response = await fetch('/api/product/7');
  const product = await response.json();
  showPrice(product);
  const stock = await (await fetch('/api/stock/' + product.id)).json();
  document.querySelector('#stock').textContent = stock.left + ' left';
}
function showPrice(product) {
  document.querySelector('#price').textContent = '$' + product.price.toFixed(2);
}
document.querySelector('#blue').onclick = loadVariant;

<script>
  import { money } from './money.js';
  let { mug } = $props();
</script>

<section id="detail">
  <h2>{mug.name}</h2>
  <p id="cost">{money(mug.price)}</p>
  <p id="colour">Glaze: {mug.colour}</p>
</section>

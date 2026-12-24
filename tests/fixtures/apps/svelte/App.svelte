<script>
  import { money } from './money.js';
  import MugDetail from './MugDetail.svelte';

  let mugs = $state([]);
  let detail = $state(null);

  async function loadMugs() {
    const response = await fetch('/api/mugs');
    mugs = (await response.json()).items;
  }
  async function pick(id) {
    const response = await fetch(`/api/mug/${id}`);
    detail = await response.json();
  }
  loadMugs();
</script>

<main>
  <h1>Mugs</h1>
  <ul>
    {#each mugs as mug (mug.id)}
      <li><button onclick={() => pick(mug.id)}>{mug.name}</button> <span class="price">{money(mug.price)}</span></li>
    {/each}
  </ul>
  {#if detail}<MugDetail mug={detail} />{/if}
</main>

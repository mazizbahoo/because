<script>
  let me = $state(null);
  let invoices = $state([]);
  let editing = $state(false);
  let name = $state('');
  let visits = $state(0);

  async function load() {
    const [a, b] = await Promise.all([fetch('/api/bench/me'), fetch('/api/bench/invoices')]);
    me = await a.json();
    invoices = await b.json();
    name = me.name;
  }
  load();
  const owed = $derived(invoices.filter((i) => !i.paid).reduce((n, i) => n + i.due, 0));
  const pounds = (pence) => `£${(pence / 100).toFixed(2)}`;
</script>

{#if me}
  <img id="avatar" src={me.avatar} alt="" width="20">
  <h1>{me.name}</h1>
  <p id="handle">@{me.handle}</p>
  <p id="bio">{me.bio}</p>
  <p id="joined">Here since {new Date(me.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
  <p id="followers">{me.followers.toLocaleString('en-US')} followers</p>
  <p id="plan">{me.plan.name} plan</p>
  <p id="seats">{me.plan.seats} seats</p>
  <p id="used">{me.plan.used * 100}% used</p>
  <button id="edit" onclick={() => (editing = true)}>Edit profile</button>
  <button id="count" onclick={() => visits++}>Count</button> <b id="visits">{visits}</b>
  {#if editing}
    <label for="name">Display name</label> <input id="name" bind:value={name}>
    <p id="greeting">Hello, {name}</p>
    <p id="renews">Renews on {me.plan.renews}</p>
    <p id="help">Your name is shown to everyone.</p>
  {/if}
  <ul>
    {#each invoices as i (i.no)}<li><b>{i.no}</b> <i>{pounds(i.due)}</i> <span>{i.paid ? 'Paid' : 'Open'}</span></li>{/each}
  </ul>
  <p id="owed">{pounds(owed)} to pay</p>
{/if}

<script setup>
import { computed, onMounted, ref, watch } from 'vue';

const query = ref('');
const answer = ref(null);
const shelf = ref(null);
const last = ref(localStorage.getItem('last-search'));
const prefs = JSON.parse(localStorage.getItem('prefs') ?? '{}');
let timer;
watch(query, (text) => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const response = await fetch(`/api/bench/books?q=${encodeURIComponent(text)}`);
    answer.value = await response.json();
  }, 60);
});
onMounted(async () => { shelf.value = await (await fetch('/api/bench/shelf')).json(); });
const available = computed(() => answer.value.books.filter((b) => b.copies > 0).length);
const short = (text) => (text.length > 60 ? `${text.slice(0, 60)}…` : text);
</script>

<template>
  <h1>Library</h1>
  <p id="last">Last time you looked for “{{ last }}”</p>
  <p id="branch">{{ prefs.branch }}</p>
  <label for="q">Search the shelves</label> <input id="q" v-model="query">
  <p id="echo">{{ query }}</p>
  <p v-if="shelf" id="shelf">Shelf {{ shelf.shelf }}, floor {{ shelf.floor }}</p>
  <p v-if="shelf" id="opens">Opens at {{ shelf.opens }}</p>
  <section v-if="answer">
    <p id="found">{{ answer.found }} books</p>
    <p id="available">{{ available }} on the shelf</p>
    <article v-for="b in answer.books" :key="b.id" :id="b.id">
      <h3>{{ b.title.toUpperCase() }}</h3>
      <p class="author">by {{ b.author }}</p>
      <p class="year">{{ b.year }}</p>
      <p class="rating">{{ b.rating.toFixed(1) }} / 5</p>
      <p class="blurb">{{ short(b.blurb) }}</p>
      <p class="copies">{{ b.copies ? `${b.copies} left` : 'All out' }}</p>
    </article>
  </section>
</template>

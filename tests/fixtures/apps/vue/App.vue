<script setup>
import { onMounted, ref } from 'vue';
import MugRow from './MugRow.vue';
import MugDetail from './MugDetail.vue';

const mugs = ref([]);
const detail = ref(null);
onMounted(async function loadMugs() {
  const response = await fetch('/api/mugs');
  mugs.value = (await response.json()).items;
});
async function pick(id) {
  const response = await fetch(`/api/mug/${id}`);
  detail.value = await response.json();
}
</script>

<template>
  <main>
    <h1>Mugs</h1>
    <ul><MugRow v-for="m in mugs" :key="m.id" :mug="m" @pick="pick" /></ul>
    <MugDetail v-if="detail" :mug="detail" />
  </main>
</template>

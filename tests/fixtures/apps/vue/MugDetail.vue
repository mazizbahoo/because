<script setup>
import { money } from './money.js';
defineProps(['mug']);
</script>

<template>
  <section id="detail">
    <h2>{{ mug.name }}</h2>
    <p id="cost">{{ money(mug.price) }}</p>
    <p id="colour">Glaze: {{ mug.colour }}</p>
  </section>
</template>

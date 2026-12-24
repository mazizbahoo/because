<script setup>
import { money } from './money.js';
defineProps(['mug']);
defineEmits(['pick']);
</script>

<template>
  <li><button @click="$emit('pick', mug.id)">{{ mug.name }}</button> <span class="price">{{ money(mug.price) }}</span></li>
</template>

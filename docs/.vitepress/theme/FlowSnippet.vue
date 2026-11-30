<script setup lang="ts">
// A snippet of the home page's example, highlighted at build time (flow.data.ts), under a head that
// names its file and who writes it. A label that is not a file name is in the font of the prose.
import { computed } from 'vue';
import { data } from './flow.data';

const props = defineProps<{ name: 'generated' | 'noCode'; file: string; who?: string }>();
const isFile = computed(() => /[./]/.test(props.file));
</script>

<template>
  <div class="uf-snippet">
    <p class="uf-pane-head">
      <span :class="['uf-pane-file', { 'uf-pane-label': !isFile }]" :translate="isFile ? 'no' : undefined">{{ file }}</span>
      <span v-if="who" class="uf-pane-who">{{ who }}</span>
    </p>
    <div class="uf-wrapcode" v-html="data[name]" />
  </div>
</template>

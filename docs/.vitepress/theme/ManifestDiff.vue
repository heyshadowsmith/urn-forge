<script setup lang="ts">
// One version of admissions.manifest.yaml as it grows: a green + marks the lines that its part adds, and a long
// section that did not change is folded into one line.
// The added lines come in one after the other: when the version changes, and the first time the file
// comes into view.
// A (?) button in its corner explains the file: each key with what the manifest language says of it
// (flow.data.ts reads it from urn-forge's own contract). A second press shows the example again.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { data, type Build, type View } from './flow.data';

// showDiff: whether the lines that the part adds have their +. The sticky file of the contract shows them
// only while a part comes in; a file of its own (on a phone) always shows them.
const props = withDefaults(defineProps<{ build: Build; showDiff?: boolean }>(), { showDiff: true });
const el = ref<HTMLElement | null>(null);
const view = ref<View>('example');
let seen = false;
let observer: IntersectionObserver | null = null;
let timer = 0;

function toggleHelp() {
  view.value = view.value === 'example' ? 'schema' : 'example';
}

// The delay between two added lines, and the length of the animation of one line, in ms.
const STAGGER = 30;
const LENGTH = 320;

async function play() {
  await nextTick();
  const root = el.value;
  if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const lines = Array.from(root.querySelectorAll<HTMLElement>('.line.uf-add'));
  lines.forEach((line, i) => line.style.setProperty('--uf-i', String(i)));
  // Restart: take the class off, let the browser see it, and put it back.
  root.classList.remove('uf-diff-play');
  void root.offsetWidth;
  root.classList.add('uf-diff-play');
  clearTimeout(timer);
  timer = window.setTimeout(() => root.classList.remove('uf-diff-play'), LENGTH + STAGGER * lines.length + 50);
}

watch(
  () => props.build,
  () => {
    if (seen) void play();
  },
);

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting) || seen) return;
      seen = true;
      void play();
      observer?.disconnect();
    },
    { threshold: 0.2 },
  );
  if (el.value) observer.observe(el.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  clearTimeout(timer);
});
</script>

<template>
  <div ref="el" :class="['uf-diff', { 'uf-diff-show': showDiff }]" :style="{ '--uf-stagger': `${STAGGER}ms`, '--uf-length': `${LENGTH}ms` }">
    <button type="button" class="uf-help" :aria-pressed="view === 'schema'" aria-label="Explain each line" title="Explain each line" @click="toggleHelp">
      <span aria-hidden="true">?</span>
    </button>
    <div class="uf-wrapcode" v-html="data.build[build][view]" />
  </div>
</template>

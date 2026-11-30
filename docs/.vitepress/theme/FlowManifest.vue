<script setup lang="ts">
// The contract section of the home page: the manifest beside its four parts. It sticks on the right
// while the parts scroll on the left (each a .uf-build-step with data-build), and shows the version
// of the file for the part at the reading line. The file takes the data-hide of that part, so the marks
// of the threads that the part does not have are plain text in it. The text of each part keeps its own
// marks all the time.
// The new lines of a part are green only while the part comes in: for the first stretch of its scroll
// (FRESH of the way to the next part). For the rest of it, the file reads plain.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Build } from './flow.data';
import ManifestDiff from './ManifestDiff.vue';
import { followAround } from './threads';

const el = ref<HTMLElement | null>(null);
const build = ref<Build>('header');
const fresh = ref(true);
const FRESH = 0.3;
let root: HTMLElement | null = null;
let frame = 0;
let watcher: MutationObserver | null = null;

// When an idea is active, its block may be out of view in a file taller than the pane: the pane scrolls
// so the block shows, without the page itself moving.
function showActiveBlock() {
  const pane = el.value;
  const id = root?.dataset.active;
  if (!pane || !id) return;
  const lines = pane.querySelectorAll<HTMLElement>(`.uf-line-${/^\d+$/.test(id) ? 't' : ''}${id}`);
  if (lines.length === 0) return;
  const box = pane.getBoundingClientRect();
  const top = lines[0].getBoundingClientRect().top;
  const bottom = lines[lines.length - 1].getBoundingClientRect().bottom;
  // The whole block, from its first line to its last; the first line wins when the block is taller.
  if (bottom > box.bottom - 8) pane.scrollTop += Math.min(bottom - (box.bottom - 8), top - (box.top + 8));
  else if (top < box.top + 8) pane.scrollTop -= box.top + 8 - top;
}

function steps(): HTMLElement[] {
  return root ? Array.from(root.querySelectorAll<HTMLElement>(':scope > .uf-build-step')) : [];
}

function track() {
  frame = 0;
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64;
  // The reading line: two fifths of the way down the space under the nav.
  const line = nav + (window.innerHeight - nav) * 0.4;
  const all = steps();
  let current = all[0];
  for (const step of all) if (step.getBoundingClientRect().top <= line) current = step;
  if (!current || !root) return;
  // How far the reading line is through the part: from its top to the top of the next part.
  const top = current.getBoundingClientRect().top;
  const next = all[all.indexOf(current) + 1];
  const end = next ? next.getBoundingClientRect().top : current.getBoundingClientRect().bottom;
  fresh.value = (line - top) / Math.max(1, end - top) < FRESH;
  for (const step of all) step.classList.toggle('is-active', step === current);
  build.value = (current.dataset.build ?? 'header') as Build;
  el.value?.setAttribute('data-hide', current.dataset.hide ?? '');
}

function onScroll() {
  if (!frame) frame = requestAnimationFrame(track);
}

onMounted(() => {
  root = followAround(el.value);
  track();
  if (root) {
    watcher = new MutationObserver(showActiveBlock);
    watcher.observe(root, { attributes: true, attributeFilter: ['data-active'] });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
});

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  if (frame) cancelAnimationFrame(frame);
  watcher?.disconnect();
});
</script>

<template>
  <div ref="el" class="uf-build-pane" aria-live="polite">
    <ManifestDiff :build="build" :show-diff="fresh" />
  </div>
</template>

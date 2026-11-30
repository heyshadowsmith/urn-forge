<script setup lang="ts">
// The request, the one sentence that the home page follows. `marks`: none (the sentence as you would
// write it), words (only the words that a definition defines), or phrases (each idea of it).
// `threads`: the ideas that this section has; the other parts of the sentence are plain text.
// A mark is the way to follow its idea: hover it, focus it, or press it to keep it highlighted.
// It looks like what it is: a prompt that you type to your coding agent, after a > sign.
import { onMounted, ref } from 'vue';
import { followAround } from './threads';

const props = withDefaults(defineProps<{ marks?: 'none' | 'words' | 'phrases'; small?: boolean; threads?: number[] }>(), {
  marks: 'none',
  small: false,
  threads: () => [1, 2, 3, 4],
});

type Part = string | { n: number; text: string };

const sentences: Record<'none' | 'words' | 'phrases', Part[]> = {
  none: ['Admit a visitor if their age is 18 or more. If not, refuse.'],
  phrases: [
    { n: 1, text: 'Admit' },
    ' ',
    { n: 2, text: 'a visitor' },
    ' ',
    { n: 3, text: 'if their age is 18 or more' },
    '. ',
    { n: 4, text: 'If not, refuse' },
    '.',
  ],
  words: ['Admit a ', { n: 2, text: 'visitor' }, ' if their ', { n: 3, text: 'age' }, ' is 18 or more. If not, ', { n: 4, text: 'refuse' }, '.'],
};

// A part of an idea that this section does not have reads as plain text.
const parts = sentences[props.marks].map((p) => (typeof p === 'string' || props.threads.includes(p.n) ? p : p.text));

const el = ref<HTMLElement | null>(null);
onMounted(() => {
  if (props.marks !== 'none') followAround(el.value);
});
</script>

<template>
  <div :class="['uf-prompt', { 'uf-prompt-small': small }]">
    <p v-if="!small" class="uf-prompt-label">To your coding agent</p>
    <div class="uf-prompt-line">
      <span class="uf-prompt-sign" aria-hidden="true">&gt;</span>
      <p ref="el" class="uf-request">
        <template v-for="(p, i) in parts" :key="i">
          <template v-if="typeof p === 'string'">{{ p }}</template>
          <span
            v-else
            :class="['uf-t', `uf-t${p.n}`]"
            :data-thread="p.n"
            data-thread-button
            role="button"
            tabindex="0"
            aria-pressed="false"
            :aria-label="`Follow idea ${p.n}: ${p.text}`"
            >{{ p.text }}</span
          >
        </template>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
// The last section of the home page: the agent's code. Pick the correct core or one of two real mistakes,
// and see the rule that catches it. The outputs are real runs (flow.runs.ts).
import { computed, onMounted, ref } from 'vue';
import { data, type Core } from './flow.data';
import RequestLine from './RequestLine.vue';
import { followAround } from './threads';

const cores: { id: Core; label: string; verdict: string; caught: boolean }[] = [
  { id: 'correct', label: 'Correct', verdict: 'Every check passes.', caught: false },
  {
    id: 'offbyone',
    label: 'Off by one',
    verdict:
      'By rule 4, is_minor: a visitor of exactly 18 was refused. All five gates pass. The scenario at the edge, age 18, fails, because it runs through the checks.',
    caught: true,
  },
  {
    id: 'everyone',
    label: 'Lets everyone in',
    verdict: 'By rule 3, is_adult: a visitor of 17 came in. All five gates pass. The scenario of age 17 fails.',
    caught: true,
  },
];

const el = ref<HTMLElement | null>(null);
const core = ref<Core>('correct');
const chosen = computed(() => cores.find((c) => c.id === core.value)!);

// Arrow keys move the choice, as the ARIA pattern of a radio group asks.
function onKeys(e: KeyboardEvent) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const i = (cores.findIndex((c) => c.id === core.value) + step + cores.length) % cores.length;
  core.value = cores[i].id;
  ((e.currentTarget as HTMLElement).querySelectorAll('button')[i] as HTMLElement | undefined)?.focus();
}

onMounted(() => followAround(el.value));
</script>

<template>
  <div ref="el" class="uf-flow uf-code" data-threads-root>
    <RequestLine marks="phrases" small />
    <div class="uf-seg" role="radiogroup" aria-label="The agent's code" @keydown="onKeys">
      <button v-for="c in cores" :key="c.id" type="button" role="radio" :aria-checked="core === c.id" :tabindex="core === c.id ? 0 : -1" @click="core = c.id">
        {{ c.label }}
      </button>
    </div>
    <div class="uf-code-grid">
      <div>
        <p class="uf-pane-head">
          <span class="uf-pane-file" translate="no">src/core.ts</span>
          <span class="uf-pane-who">The agent writes it.</span>
        </p>
        <div class="uf-wrapcode" v-html="data.code[core]" />
        <p :class="['uf-verdict', chosen.caught ? 'uf-verdict-caught' : 'uf-verdict-clear']" aria-live="polite">
          <span :class="chosen.caught ? 'uf-word-fail' : 'uf-word-pass'">{{ chosen.caught ? 'CAUGHT' : 'PASS' }}</span>
          {{ chosen.verdict }}
        </p>
      </div>
      <div>
        <p class="uf-pane-head">
          <span class="uf-pane-file uf-pane-label">CI</span>
          <span class="uf-pane-who">urn-forge runs it.</span>
        </p>
        <div class="uf-wrapcode" v-html="data.test[core]" />
        <p class="uf-gates" translate="no">
          <span class="uf-gates-cmd">$ npx urn-forge verify --base main</span>
          <span>{{ data.verify[core] }}</span>
        </p>
      </div>
    </div>
  </div>
</template>

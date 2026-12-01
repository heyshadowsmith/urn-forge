import { defineConfig } from '../../../src/config.js';

export default defineConfig({
  domains: [{ out: 'generated', core: 'core.ts', shell: ['features/support'] }],
});

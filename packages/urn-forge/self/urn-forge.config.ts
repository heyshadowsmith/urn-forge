// urn-forge's own domain. Paths are relative to this file.
import { defineConfig } from 'urn-forge/config';

export default defineConfig({
  tsconfig: '../tsconfig.json',
  // urn-forge runs its own decisions through this harness: src/self.ts is the shell of self/. Two tests read
  // the checks of the generated file.
  domains: [{ out: 'generated', core: 'core.ts', shell: ['../src/self.ts', '../tests/self.test.ts', '../tests/agents.test.ts'] }],
});

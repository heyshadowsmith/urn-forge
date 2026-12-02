// urn-forge's own contract, in five domains: one for each capability of urn-forge. Paths are relative to this file.
import { defineConfig } from 'urn-forge/config';

// urn-forge runs its own decisions through these harnesses: src/self.ts is their shell. Two tests read the
// checks of the generated files.
const shell = ['../src/self.ts', '../tests/self.test.ts', '../tests/agents.test.ts'];
const domain = (name: string) => ({
  manifest: `${name}/${name}.manifest.yaml`,
  out: `${name}/generated`,
  core: `${name}/core.ts`,
  features: `${name}/features`,
  shell,
});

export default defineConfig({
  tsconfig: '../tsconfig.json',
  domains: [domain('contract_language'), domain('contract_evolution'), domain('verification'), domain('enforcement'), domain('reporting')],
});

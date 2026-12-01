import { defineConfig } from 'urn-forge/config';

// One domain at the default paths: the one *.manifest.yaml of this folder, src/generated,
// src/core.ts, features and tsconfig.json. shell lists the files and the folders that call
// the core through runOperation; none yet. With a second domain, add it to domains.
export default defineConfig({
  domains: [{ shell: [] }],
});

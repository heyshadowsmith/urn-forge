import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Tests of the Postgres schema start PGlite, about a second each, some of them a few times in one test.
    testTimeout: 30_000,
    // The pure modules are covered in full: each decision that reads no file and prints nothing has a test.
    coverage: {
      provider: 'v8',
      include: [
        'src/project-paths.ts',
        'src/verify/summary.ts',
        'src/diff/summary.ts',
        'src/diff/versions.ts',
        'src/generate/plan.ts',
        'src/verify/base.ts',
        'src/verify/gate-rules.ts',
        'src/gherkin/patterns.ts',
        'src/gherkin/outcome.ts',
      ],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});

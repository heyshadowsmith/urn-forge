/**
 * The checks of each commit, on its staged files (planning/repo-strictness-plan.md). Prettier and the
 * sentence fix of markdownlint change only the layout, so they fix; oxlint and ESLint only check, as their
 * fixes can change what code does. npm run check runs the checks of the whole project.
 */
import type { Configuration } from 'lint-staged';

const config: Configuration = {
  // A file that oxlint ignores (docs/.vitepress/**) passes, as ESLint's --no-warn-ignored does.
  '*.{ts,mts,js,mjs}': ['prettier --write', 'oxlint --no-error-on-unmatched-pattern', 'eslint --no-warn-ignored'],
  '*.{json,yml,yaml}': ['prettier --write'],
  '.github/workflows/*.yml': ['eslint --no-warn-ignored'],
  '*.md': ['markdownlint-cli2 --fix', 'node scripts/ste-check.ts'],
};

export default config;

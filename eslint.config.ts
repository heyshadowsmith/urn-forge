/**
 * The lint of urn-forge's own code, after the strict settings of agentic-dev-vue-starter
 * (planning/repo-strictness-plan.md): the type-checked rules of typescript-eslint, the problem rules of
 * unicorn, sonarjs, the rules of vitest for tests, limits of size and complexity, the purity of the pure
 * modules, and the security of the workflows. No inline config can turn a rule off.
 */
import { globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';
import sonarjs from 'eslint-plugin-sonarjs';
import vitest from '@vitest/eslint-plugin';
import oxlint from 'eslint-plugin-oxlint';
import prettier from 'eslint-config-prettier/flat';
import actionlint from 'eslint-plugin-actionlint';
import { fileURLToPath } from 'node:url';

const isOn = (setting: unknown): boolean => {
  const level: unknown = Array.isArray(setting) ? setting[0] : setting;
  return level !== undefined && level !== 'off' && level !== 0;
};

/** The rules of unicorn that find problems, not those of style. */
const unicornProblems = Object.fromEntries(
  Object.entries(unicorn.configs.recommended.rules ?? {}).filter(
    ([name, setting]) =>
      isOn(setting) &&
      !isOn(unicorn.configs.unopinionated.rules?.[name]) &&
      unicorn.rules?.[name.replace('unicorn/', '')]?.meta?.type === 'problem' &&
      name !== 'unicorn/no-array-callback-reference',
  ),
);

const code = ['packages/urn-forge/{src,self,tests,bin,scripts}/**/*.{ts,mts,js,mjs}', 'scripts/**/*.{mjs,ts}', '*.ts'];
const tests = ['packages/urn-forge/tests/**/*.ts'];

/** The pure modules of the architecture plan: decisions that read no file and print nothing. */
const pure = [
  'packages/urn-forge/src/project-paths.ts',
  'packages/urn-forge/src/verify/summary.ts',
  'packages/urn-forge/src/diff/summary.ts',
  'packages/urn-forge/src/diff/versions.ts',
  'packages/urn-forge/src/generate/plan.ts',
  'packages/urn-forge/src/verify/base.ts',
  'packages/urn-forge/src/verify/gate-rules.ts',
  'packages/urn-forge/src/gherkin/patterns.ts',
  'packages/urn-forge/src/gherkin/outcome.ts',
];

const impure = [
  'process',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'setImmediate',
  'queueMicrotask',
  'fetch',
  'console',
  'globalThis',
].map((name) => ({
  name,
  message: 'A pure module reads nothing of the process and the machine: take it as an argument from the shell.',
}));

export default tseslint.config(
  globalIgnores([
    '**/coverage/**',
    '**/node_modules/**',
    '**/generated/**',
    'docs/**',
    'packages/urn-forge/tests/fixtures/**',
    'packages/urn-forge/templates/**',
    'packages/urn-forge/tests/golden/**',
  ]),
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } },
  {
    files: code,
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked, unicorn.configs.unopinionated, sonarjs.configs.recommended],
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['scripts/*.mjs', 'packages/urn-forge/scripts/*.mjs', 'packages/urn-forge/bin/*.js', 'packages/urn-forge/src/gherkin/*.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      ...unicornProblems,
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      // The adjustments of the starter: a number in a template is text, and sort and reverse in place are fine.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowAny: false, allowBoolean: false, allowNever: false, allowNullish: false, allowNumber: true, allowRegExp: false },
      ],
      'unicorn/no-array-sort': 'off',
      'unicorn/no-array-reverse': 'off',
    },
  },
  { files: tests, ...vitest.configs.recommended },
  {
    files: tests,
    rules: {
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
      'vitest/warn-todo': 'error',
      'max-lines-per-function': 'off',
    },
  },
  {
    files: pure,
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: '^node:(?!path$)', message: 'A pure module does no I/O: only node:path.' }] }],
      'no-restricted-globals': ['error', ...impure],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Take randomness as an argument from the shell.' },
        { object: 'Date', property: 'now', message: 'Take the time as an argument from the shell.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'Take the time as an argument from the shell.' },
        { selector: ':function[async=true]', message: 'A pure module is synchronous.' },
        { selector: 'ImportExpression', message: 'A pure module imports nothing on demand.' },
      ],
    },
  },
  ...oxlint.buildFromOxlintConfigFile(fileURLToPath(new URL('.oxlintrc.json', import.meta.url))),
  // One config or several, as the plugin gives it: a plain list for tseslint.config.
  ...[actionlint.configs.actionlintOnly].flat(),
  prettier,
);

# urn-forge plan: the strict settings of the starter

This plan applies to urn-forge's repository the strict settings of [agentic-dev-vue-starter](https://github.com/heyshadowsmith/agentic-dev-vue-starter), item by item, in one pull request with the implementation.
The rows are the ones of the review in the session of 2026-11-29.

## What is in

| Group | Rows | What changes |
| --- | --- | --- |
| TypeScript | 1, 2, 3 | `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedSideEffectImports`, `noUnusedParameters`, `allowUnreachableCode: false` and `erasableSyntaxOnly` in the tsconfig of the package |
| CI and its security | 26, 27, 28, 29, 30, 31, 32, 37 | Each action pinned to a commit. `persist-credentials: false`. No `${{ }}` in a `run:`. A job of zizmor, and actionlint. Secretlint. `npm audit` of the dependencies that ship. A check of duplicate dependencies. `packageManager` and `engines` |
| Lint and format | 5, 6, 7, 8, 9, 11, 12, 14, 19, 20 | ESLint with the type-checked rules of typescript-eslint, the problem rules of unicorn, sonarjs, the vitest rules, limits of size and complexity, no inline config, and the purity rules on the pure modules; oxlint; Prettier; `.editorconfig` |
| Dead code and coverage | 17, 18 | knip, as errors. Coverage of the pure modules, with a floor |
| Docs | 21, 22 | ste-lint, with no warning, on the docs of users and agents. markdownlint |
| Commits | 23, 24, 25 | commitlint on the title of a commit and of a pull request: a type and at most 72 characters, with a body and trailers allowed. husky and lint-staged on each commit |
| Agent tooling | 33, 34, 35, 36 | `.claude/settings.json`: a hook that checks each edited file, a hook that installs the dependencies, and an allow-list of the checks. `AGENTS.md` of the repository tells it |

## What is out

| Row | Why |
| --- | --- |
| 10: no comment at all | The comments of urn-forge are its documentation of the code, and `// self:` marks an implementation for the test of direct calls |
| 13: `.gitattributes` | A guard for Windows, which is not a target |
| 15: a functional core with no loop, `let` or `throw` | A rewrite of the compiler and of the rule language. Row 14 gives what matters: no I/O in a pure module |
| 16: archlint | The test of runtime import cycles and row 14 cover its layers and cycles |

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | The limits of size and complexity | Errors at the limits of the starter, with each file or function over a limit listed in the config by name, so that a new one fails and the list only gets shorter |
| 2 | The pure modules | The files that the architecture plan made pure, by name, in the config. They import no `node:` module but `node:path`, read no `process`, `Date.now`, `Math.random` or timer, and have no `async` |
| 3 | Coverage | The floor is the coverage of the pure modules when it is first measured, rounded down, so that it can only go up |
| 4 | Commit messages | A Conventional Commits title of at most 72 characters. The body and the trailers stay, as each commit of urn-forge has them. The commits of the past are not linted |
| 5 | Formatting | Prettier with the style of the code as it is (single quotes, semicolons, a width of 160), so that the format commit changes as little as it can |
| 6 | ste-lint | On `docs/`, the `README` files and `AGENTS.md`: the pages that the docs style puts under ASD-STE100. Not on `planning/` and `audit/`, which are notes |

## Build order

One commit for each group, each with `npm run check` green: TypeScript; CI and its security; lint and format; dead code and coverage; docs; commits; agent tooling; then the plan notes.

## What was built

| Group | Result |
| --- | --- |
| TypeScript | The seven flags. Parameter properties became declared fields, for `erasableSyntaxOnly`. The generated checks of an operation name a parameter that their rules do not read with `_`, for `noUnusedParameters` |
| CI and its security | Each action pinned to a commit, with `persist-credentials: false` and the expressions of `run:` in `env`. A job of zizmor, which found 4 high findings in the old workflows and none in the new ones. actionlint through ESLint. Secretlint and `npm audit --omit=dev` in `npm run check`. `packageManager` |
| Lint and format | `eslint.config.ts`: the type-checked rules of typescript-eslint, unicorn, sonarjs and vitest, the limits of the starter as errors, no inline config, and the purity rules on the eight pure modules. oxlint before ESLint. Prettier and `.editorconfig` |
| Dead code and coverage | knip, with the dead exports that it found removed. The coverage of the pure modules is 100%, with the tests that it needed, and its floor is 100% |
| Docs | markdownlint with one sentence on each line, on each Markdown file but `audit/`. ste-lint on the docs of users and agents, through `scripts/ste-check.ts` |
| Commits | commitlint, the workflow **Commits** for the titles of a pull request and of its commits, and the hooks of husky and lint-staged |
| Agent tooling | `.claude/settings.json` with the hook of each edit (`scripts/check-edited-file.ts`), the hook that installs the dependencies, and the allow-list. The root `AGENTS.md`, and the new checks in `CONTRIBUTING.md` |

Changes from the plan:

- **The old problems are in records, not in the config.** ESLint found 1185 problems in 86 files, and ste-lint 222 findings in 8 files.
  A list by name in the config of so many is not readable.
  ESLint's bulk suppressions (`eslint-suppressions.json`) record them by file and rule, and an unused suppression fails, so the record only gets shorter.
  ste-lint has no such record, so `scripts/ste-check.ts` keeps one (`ste-baseline.json`) in the same way.
- **No autofix of ESLint.** `eslint --fix` on the code changed what it does: the type check and the tests failed after it.
  The record took the problems as they are, and each fix is a change of its own.
- **markdownlint's MD038 is off.** Its fix moved the spaces of code spans, which changed the text that they show.
  The other fixes changed only white space; a script compared each file with `main` to show it.
- **Row 32 is not done.** `npm dedupe --dry-run` and `npm find-dupes` both stop with an error of npm on this lockfile.
- **oxlint's `no-standalone-expect` and `expect-expect` are off.** The tests call `it` through names such as `target.x` and `finding.A11`, which these rules do not see as tests: 190 false findings.
- **The coverage floor is 100%,** not a lower number rounded down: the gap at the first measure was 1 to 2%, and tests closed it.
- **The CEL conditional names its first branch `whenTrue`,** not `then`, which unicorn's `no-thenable` refuses.
- **`@vitest/eslint-plugin` is pinned to 1.6.27.** Version 1.6.28 asks for TypeScript 6, and urn-forge uses 5.9, so `npm ci` stopped on the conflict in CI.
  `npm install` had kept the conflict in the lockfile, and the local check passed on it.
- **actionlint checks the scripts of the workflows only where shellcheck is installed.** The runners of GitHub have it, so CI found an unquoted `$QUICK` that the local lint did not.
- **`prepare` is `husky || true`.** The deployment of the docs installs with no dev dependencies, so husky is not there, and a plain `husky` stopped the install.
- **The titles of this pull request's first commits were written again** as Conventional Commits, so that the new workflow passes on its own pull request.

The sabotages, each caught:

1. `Date.now()` in a pure module → ESLint's purity rule.
2. A key that does not exist in a workflow → actionlint.
3. A token in the format of GitHub in a file → Secretlint.
4. A new sentence against ASD-STE100 in a page of the docs → `scripts/ste-check.ts`.
   A fixed finding with the record not written again → the same script.
5. A commit title that is not a Conventional Commit → commitlint, exit 1, and the hook of the message stops the commit.
6. A lint error in a staged file → the pre-commit hook: the commit of the agent tooling itself was stopped once, by `unicorn/prefer-ternary`.
7. An `any` in an edited file → `scripts/check-edited-file.ts`, exit 2, with the output of Prettier and ESLint.
8. A function of a pure module with no test → the coverage floor: 97% of the functions, under 100%.

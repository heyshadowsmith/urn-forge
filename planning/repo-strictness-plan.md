# urn-forge plan: the strict settings of the starter

This plan applies to urn-forge's repository the strict settings of [agentic-dev-vue-starter](https://github.com/heyshadowsmith/agentic-dev-vue-starter), item by item, in one pull request with the implementation. The rows are the ones of the review in the session of 2026-11-29.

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

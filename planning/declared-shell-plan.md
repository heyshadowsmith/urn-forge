# urn-forge plan: a shell that each domain declares

Dec 1, 2026

In 0.4.0, gate 2 finds the shell itself: each file of the tsconfig that imports a core.
Thus the boundary of a domain is not in a file that a person can read and review.
This plan makes the boundary declarative again: each domain of the config lists its shell.
Gate 2 then checks that the code agrees with the list, in the two directions.

## What is in

| Group | What changes |
| --- | --- |
| 1. The declaration | Each domain of the config has `shell`: the files and the folders that can call its core. It is necessary. A config needs `domains`, and `verify` needs a config |
| 2. The check of the declaration | A file of the tsconfig that imports the core or the generated file, and is not in the shell, is the error `outside-shell`. An import through a file that exports the core again counts as an import |
| 3. The check of the shell | Gate 2 checks each file of the shell for `direct-call` and `suppressed-check`, also when the tsconfig does not include it. A shell path that does not exist, or that has no TypeScript file, is `missing-input` |

## What is out

- A pattern with `*` in a shell path.
  A path is a file or a folder, as `core` and `features` are.
- A list of the files that a domain cannot import.
  The order of the folders of an app is the work of a tool for layers, such as archlint or ESLint.

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | Where the shell is | In each domain: `domains[].shell`, a list of paths relative to the config. Each domain has its own callers |
| 2 | A domain with no `shell` | `config-invalid`, for each command, as the config has the wrong shape. An empty list is correct: a domain that no file calls yet |
| 3 | A config with no `domains` | `config-invalid`: the shell is in a domain, so a config lists its domains. The defaults of the paths of a domain stay |
| 4 | `verify` with no config | `config-invalid`: gate 2 needs the declared shell. `compile`, `test` and `diff` need no config |
| 5 | `shell` at the top of the config | `config-invalid`, with the message that it moved into `domains`, as the other keys of a domain |
| 6 | What an import of the core is | An import of the file of the core, or of the generated file, or of a file that exports one of them again (`export … from`, or `export { name }` of a name that it imports from one of them). A file that the core imports, such as a file of constants, is not the core |
| 7 | Which files `outside-shell` reads | The files of the tsconfig of gate 1, less the core files and the generated file. A file that the tsconfig does not include is not read: the methodology says so |
| 8 | A shell path that is a core file | It is not a shell file. A shell folder can hold the core |
| 9 | The version | 0.5.0: a config with no `shell` in a domain now fails |

## Migration from 0.4

1. Add `shell` to each domain of the config: the files and the folders that call its core.
   An empty list, for a domain that no file calls.
2. Run `urn-forge verify`.
   Each `outside-shell` names a file that calls the core and is not in a shell: add it, or remove its import.

Migration from 0.3: move `shell` from the top of the config into each domain.

## Build order

One pull request: this plan, then one commit for each step, each with its tests and `npm run check` green.

| # | Step |
| --- | --- |
| 1 | `shell` in each domain, required, and `domains` required, in the config, `init` and `self/` |
| 2 | Gate 2: the declared shell, `outside-shell` with the files that export the core again, and `missing-input` |
| 3 | The docs, the notes, the sabotages and 0.5.0 |

## Acceptance

- A domain with no `shell` fails with `config-invalid`, and the message names the domain.
- A file of the tsconfig that imports the core and is not in the shell fails with `outside-shell`.
- A file that imports the core through a file that exports it again fails with `outside-shell`, and when it is in the shell, a direct call in it fails with `direct-call`.
- A shell file that the tsconfig does not include is checked.
- A shell path that does not exist fails with `missing-input`.
- A file that imports only a file of constants of the core is not a shell file.
- The starter of `init` passes `verify`, and the tarball test passes with npm and pnpm.

## What was built

| Step | Result |
| --- | --- |
| 1 | `shell` in each domain, necessary, and `domains` necessary in a config. `verify` with no config is `config-invalid`. `shell` at the top of a config moved into `domains`. The fixture declares its step glue, `self/` declares `src/self.ts`, and the starter declares `[]` |
| 2 | Gate 2 checks each file of the declared shell, also outside the tsconfig. `outside-shell` names each other file of the tsconfig that imports the core or the generated file, at the line of the import. `missing-input` names a shell path with no file |
| 3 | The docs, these notes, the sabotages and 0.5.0 |

Changes from the plan:

- **An export of types only is not a door.**
  In a trial on Echolocation, `src/game/session.ts` was in the shell of `cavern` only because `generator.ts` has `export type { ChunkKind } from` the generated file.
  A type cannot call the core, so `export type`, and a name with `type` in `export { … }`, do not make a door.
- **The tests of `self/` are in its shell.**
  The package tsconfig includes the tests, and two tests read the checks of the generated file of `self/`.
  They are callers, so `self/` declares them.
- **0.5.0 came with step 2, not step 3.**
  The new code is in the vocabulary of `self/`, so its manifest and the package changed version with the code.

A trial on Echolocation, from 0.3.0: with `shell: []` in each domain, `verify` named 23 files with `outside-shell`, each under its domain.
With these files in the shells, `verify`, `test`, `verify --base` and the checks of Echolocation pass.

The sabotages, each caught:

1. No `outside-shell` → the test of a file in a deeper folder.
2. No export again → the test of each form of an export again.
3. No check of a declared shell file → the test of a file that imports no core.
4. No `missing-input` for a shell path → the test of a shell path that does not exist.
5. `shell` not necessary → the test of a domain with no shell.
6. `verify` with no config → the test of `verify` with no config.
7. Each core file is a door → the test of a file of constants.
8. `shell` at the top of a config accepted → the test of a config with `shell` at its top.
9. An export of types is a door → the test of an export of types.

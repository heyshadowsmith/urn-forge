# urn-forge plan: decisions out of the shell

This plan builds the architecture group of [the v0.2.2 CLI improvement spec](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/audit/cli-improvement-spec.md): tasks 18 to 23, from findings B2 to B5, B7, B8, B10 and B11, and C7. The trust and startup plans already did B1, B6 and B9.

An agent reads the output of the commands, not this code, so this plan changes no output. What it changes is how a later change can break that output. Today the decisions of the commands sit in `cli.ts` with the reads, the writes, git and the printing. A decision there can be tested only on a project on disk, and a change to one decision can change another without a test that names it.

Checked on `main` (0.2.5):

| Finding | Today |
| --- | --- |
| B2: the presentation layer | `cli.ts` has 542 lines: `Report` and `CliIo`, the config and the paths, git, and the handlers of `compile`, `verify` and `init`. `diff/command.ts` imports `Report`, `display`, `showDiagnostics` and `unreadable` from `cli.ts` |
| B3: the verdict of `verify` | `verifyCommand` (83 lines) runs the gates, removes the shell problems that two domains share, counts the warnings, builds the failure line and prints. Each of these needs a project on disk, a tsconfig and TypeScript to test |
| B4: the project | `project()` reads the config, resolves each path, and finds two domains with one path. It reports through two channels: `report.problem` and `throw new UsageError` |
| B5: git | `baseContract` calls `git` through `execFileSync`. The `ls-tree` of the features and the `show` of each feature are in no `try`: an error there is `internal-error`, exit 3, not a problem of gate 5. Gate 5 can be tested only with a real repository |
| B7, C7: the generated files | `write.ts` and `verify/drift.ts` each compare the generated files with the folder (the same, different, missing, not made any more), and each reads the folder. `compile` writes a file in place, so a stopped write leaves half a file |
| B8: `report.domain` | `Report` has a field that the next problems take as their domain. It is set and reset at 5 places, and the order of the calls decides the domain of a problem |
| B10: package files | `rules.ts` reads `standard.manifest.yaml` once; `generate/code.ts` reads `runtime.ts` again for each `generate` |
| B11: `init` | `initProject` checks, fills the templates, merges `package.json` and writes, in one loop |

## Decisions to confirm

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| 1 | The rule | **A decision is a pure function in a module that reads no file and prints nothing. The shell reads, calls the decision, and prints its result. The commands are the shell** | One rule for each step below. It is the rule of the core of a domain that urn-forge checks, applied to urn-forge |
| 2 | The modules | **`src/report.ts`: `CliIo`, `Problem`, `Report`, `display`, `lineOf`, `showDiagnostics`, `unreadable`. `src/commands/compile.ts`, `verify.ts`, `diff.ts` and `init.ts`: one handler each; `diff/command.ts` moves to `commands/diff.ts`. `cli.ts` keeps `main`: the options, the format, the dispatch and the catch, under 150 lines. It re-exports `main`, `lineOf`, `Report` and `UsageError`** | A command module imports `report.ts`, never `cli.ts`. `entry.ts` still loads `cli.ts` only for a command, so the test of what `--help` loads does not change |
| 3 | The decisions | **Five pure functions, each with unit tests that need no folder: `resolveProject(config, flags, at)` (B4), `summarizeVerify(domains)` (B3), `planGenerated(existing, files)` (B7), `planInit(input)` (B11), and `baseContract(reader, …)` with a reader of the tree (B5)** | These are the decisions that the spec found in the shell. Each one now has a test that names it |
| 4 | One channel for the project | **`resolveProject` returns its result: a project, a usage error, or problems. The shell turns a usage error into `UsageError`, and the problems into `config-invalid`** | One return, and the same messages and exit codes as today |
| 5 | Git | **`src/git.ts`: `gitTree(cwd)` gives `{ root, hasCommit, show, list }`, and each call is in a `try`. A failure of `show` or `list` is a problem of gate 5, `base-unreadable`, not exit 3. The meaning of `base-unreadable` gets "or git cannot read the contract at the ref". A test gives gate 5 a reader in memory; the test with a real repository stays** | It closes the hole of B5 with the code of gate 5 for a base that cannot be read. Gate 5 gets tests of each case without `git init` |
| 6 | The domain of a problem | **No `report.domain`. Each problem names its domain, or has none** | The domain of a problem is then in the code that makes it, not in the order of the calls |
| 7 | Writing a generated file | **`compile` writes each file to a temporary file in the same folder, then renames it. The writer and gate 4 use one `planGenerated`, over the files of the folder that the shell reads** | A stopped `compile` leaves the old file or the new one, never half of one. A rename in one folder replaces the file in one step on each system that urn-forge supports |
| 8 | Package files | **`src/assets.ts` reads each package file once: `standard.manifest.yaml`, `runtime.ts`, the templates and the skill. `compileManifest` keeps its signature** | Each read of a package file is in one module, read once. Passing the files into `compileManifest` would change the public API for no user |
| 9 | The test of direct calls | **`tests/self.test.ts` reads each file of `src/`, not a list of shell files** | The list names `cli.ts` and `diff/command.ts`, which move. A new command module must not be able to call a decision of `self/` outside the harness without a test failing |
| 10 | The output | **A golden test first: the text and the JSON of each command over about 15 cases (a pass, each gate failing, two domains, gate 5, a usage error, `init`). Each step keeps it byte for byte** | The steps move code. The golden test shows that the output did not move with it |
| 11 | The version | **0.2.6** | Decision 5 changes the meaning of `base-unreadable` in `self/`, which gate 5 refuses at the same version. No other output, code, fix or report definition changes |

Not in this plan: declaring these decisions in `self/`, as operations with scenarios. They decide how the commands work, not what an agent can rely on, and `self/` already states their results: the codes, the reports, and the rule that a failed gate fails. A later plan can add one if an agent needs it.

## Build order

| Step | Commit | Done when |
| --- | --- | --- |
| 1 | The golden test (decision 10), and the test of direct calls over all of `src/` (decision 9) | Both pass on `main` |
| 2 | `src/report.ts`, and each problem with its domain (decisions 2 and 6) | No module imports `cli.ts` but `entry.ts` and the tests; the golden test passes |
| 3 | `src/commands/` (decision 2) | `cli.ts` is under 150 lines; the golden test passes |
| 4 | `resolveProject` (decisions 3 and 4) | Its unit tests cover a flag against the config, a path relative to the config, a flag with two domains, and each clash |
| 5 | `src/git.ts` and `baseContract` with a reader (decision 5), with `self/` and 0.2.6 | A reader in memory tests each case of gate 5; a `show` that fails gives `base-unreadable` |
| 6 | `summarizeVerify` (decision 3) | Its unit tests cover the shared shell problems, the warnings of the manifest and of the gates, and the failure line of one and of two domains |
| 7 | `planGenerated`, the writer and gate 4 through it, and the rename (decision 7) | Its unit tests cover the same, different, missing and not-made files; the writer writes through a temporary file |
| 8 | `planInit` and `src/assets.ts` (decisions 3 and 8) | Its unit tests cover a file that exists, `package.json` that is not an object, and the merge of the scripts |
| 9 | `contributing/architecture.md` and `add-a-diagnostic.md` (they name `cli.ts` for `lineOf` and the writes), the plan notes, and the sabotages | The check passes |

## Sabotages

1. `summarizeVerify` stops removing the shared shell problems → its unit test, and the golden case of two domains.
2. The reader of the tree throws for a feature → the test of gate 5 with a reader in memory: `base-unreadable`, not exit 3.
3. The writer writes in place again → the test of the writer, which records each write and rename.
4. A problem of gate 3 without its domain → the golden JSON of two domains.
5. `resolveProject` resolves a flag against the config folder → its unit test.

## Risks

- **The golden test is only as good as its cases.** A path of the output that no case reaches can change without a word. The existing tests of `cli.test.ts`, `bin.test.ts` and `domains.test.ts` pin more lines, and they stay.
- **A temporary file in the out folder.** If `compile` stops between the write and the rename, a temporary file stays. Its name does not end in `.generated.ts`, so gate 4 and the writer do not take it as a generated file. The next `compile` removes it.
- **Most of the diff is moves.** Steps 2 and 3 are moves, with no change to the code that moves, so that a reviewer can read them as moves.

## What was built

| Step | Result |
| --- | --- |
| 1 | `tests/golden.test.ts`: the text and the JSON of `compile`, `verify`, `diff`, `init` and a wrong command line over 10 cases, in `tests/golden/`. The test of direct calls reads each file of `src/` |
| 2 | `src/report.ts`: `CliIo`, `Problem`, `Report`, `display`, `lineOf`, `showDiagnostics`, `unreadable` and `fixFor`. `Report` has no `domain` field |
| 3 | `src/commands/`: `compile.ts`, `verify.ts`, `diff.ts` (from `diff/command.ts`) and `init.ts`; `src/project.ts`. `cli.ts` has 77 lines, not 542 |
| 4 | `resolveProject` in `src/project-paths.ts`, with one result: the project, a usage error, or the clashes |
| 5 | `src/git.ts` and `baseContract` in `src/verify/base.ts`, over a `TreeReader`. A read that fails is `base-unreadable`, and its meaning says so; 0.2.6 |
| 6 | `summarizeVerify` in `src/verify/summary.ts` |
| 7 | `planGenerated` in `src/generate/plan.ts`, which the writer and gate 4 follow. The writer writes through a temporary file and a rename, and removes a temporary file that a stopped `compile` left |
| 8 | `planInit` in `src/init.ts`, and `src/assets.ts`, which reads each file of the package once |
| 9 | `contributing/architecture.md` has a table of the modules of the CLI, and `add-a-diagnostic.md` names `report.ts` for `lineOf` |

Changes from the plan:

- **The pure decisions are in their own modules,** not in `project.ts` and `write.ts`, which read files: `project-paths.ts` and `generate/plan.ts`. `planInit` stays in `init.ts`, as the gathering of `initProject` is ten lines.
- **The writer takes its file operations as an argument,** so that a test records each write and rename (sabotage 3). The default is the file system.
- **Sabotage 1 found a weak golden case.** The shell file of the case of two domains called only the core of the first domain, so the second domain never reported its problem, and the case did not reach the step that keeps a shared problem once. The file now also has `@ts-nocheck`, which gate 2 of each domain finds.
- **Found, and not changed:** in the case of two domains, the summary of gate 2 of the second domain says "1 problem(s)" and lists none, as its problem is shown under the first domain. This plan changes no output, so `tests/golden/verify-domains.txt` records it. A later change can count the problems after `summarizeVerify`.

The sabotages, each caught:

1. `summarizeVerify` keeps each shared shell problem → its unit test, and (after the change above) the golden case of two domains.
2. A `GitReadError` that escapes `baseContract` → the test of gate 5 with a reader in memory.
3. The writer writes in place → the test of the writer, which records each write and rename.
4. A problem of a gate without its domain → 4 golden cases, by the `domain` of each JSON problem.
5. `resolveProject` resolves a flag against the config folder → its unit test.

# urn-forge plan: gate 1 remembers what it checked

This plan builds task 29 of [the v0.2.2 CLI improvement spec](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/audit/cli-improvement-spec.md), from finding C5. An agent runs `verify` after each change, and gate 1 type-checks the whole program of the core each time, also the files that did not change.

Measured on `main` (0.2.7), on the 4-core machine of the cloud session, with the program of `self/` (227 files):

| | Time |
| --- | --- |
| The type check of gate 1, cold | 1592–1959 ms |
| The same check with the incremental cache of TypeScript, warm | 813–841 ms (the first run, which writes the cache, 1845 ms) |
| `verify --config self/urn-forge.config.ts`, end to end | 2466 ms, the median of 5 |

The cache file is 48 KB. Both ways give the same diagnostics. TypeScript decides what to check again from the hash of each file of the program and from the compiler options, so a changed file, a changed dependency or a changed tsconfig is checked again.

## Decisions to confirm

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| 1 | On by default, or a flag | **On by default, with no flag and no option** | The agent that runs `verify` in a loop is the user that this is for, and it would not know to ask for a flag. A cache that gives the same verdict needs no switch |
| 2 | Where the cache is | **`node_modules/.cache/urn-forge/` in the folder of the config (the working directory when there is no config), and only when that `node_modules` exists. One file for each tsconfig and core: `<hash of the paths, of the version of urn-forge and of TypeScript>.tsbuildinfo`** | It is where tools keep caches, a project keeps `node_modules` out of git as a rule, and the folder goes when the dependencies are installed again. A project with no `node_modules` gets no file: urn-forge writes nothing into its sources. The tests run on copies with no `node_modules`, so they write no cache unless a test asks for one |
| 3 | A cache that cannot be used | **A cache file that cannot be read or parsed is ignored, and gate 1 checks the whole program. A cache that cannot be written is ignored. Neither is a problem of the report** | The cache only makes `verify` faster. It must never fail `verify` or change its output |
| 4 | Two runs at once | **The cache is written to a temporary file in the same folder, then renamed, as `compile` writes** | Two `verify` runs in parallel each leave a whole file, never half of one |
| 5 | Gate 2 | **Gate 2 builds on the program of gate 1, as today, from the builder's program** | Gate 2 keeps its reuse of the files of gate 1 |
| 6 | The output | **No change: the summary of gate 1 does not say whether the cache was used** | The output of a run stays the same with a cold cache and a warm one, so the golden test holds |
| 7 | How to start over | **The CLI reference says where the cache is, and that deleting the folder is always safe** | A person who suspects the cache has one step to rule it out |
| 8 | The version | **0.2.7 stays** | No code, fix, report definition or output changes, so `self/` does not change |

## Build order

| Step | Commit | Done when |
| --- | --- | --- |
| 1 | The tests, with `it.fails`: a warm run gives the output of a cold run; a type error made after a warm run is found; a changed tsconfig is checked again; a corrupt cache file and a cache folder that cannot be written give the output of a cold run; a project with no `node_modules` gets no cache file | They fail: there is no cache |
| 2 | The cache in gate 1 (decisions 1 to 5) | The tests pass, and a project with no `node_modules` writes nothing |
| 3 | The CLI reference (decision 7), the times in the notes, and the sabotages | The check passes; the notes give the times of a starter project, cold and warm |

## Sabotages

1. Leave the core out of the key of the cache file → the test of a type error made after a warm run, in a project with two cores.
2. Fail `verify` when the cache cannot be written → the test of a cache folder that cannot be written.
3. Write the cache when the folder has no `node_modules` → the test of a project with no `node_modules`.

## Risks

- **A wrong verdict from the cache.** The tests of step 1 check each way the program can change. TypeScript's own `tsc --incremental` uses the same mechanism.
- **The gain is for projects with a `node_modules`.** That is each project that installs urn-forge. `self/` and the test fixtures have none, so CI keeps its times.

## What was built

| Step | Result |
| --- | --- |
| 1 | `tests/cache.test.ts`: a warm run gives the output of a cold run; a type error made after a warm run is found; a changed tsconfig is checked again; a corrupt cache file is ignored and written again. Two guards: a cache folder that cannot be written, and no `node_modules` |
| 2 | Gate 1 checks the core through TypeScript's incremental builder when the folder of the config has a `node_modules`. The diagnostics come in the order of `getPreEmitDiagnostics`. A cache file that cannot be read is removed and the program is checked as if there were none; a cache that cannot be written is ignored |
| 3 | The CLI reference, the help of `verify` and `AGENTS.md` say "writes no file of the project", and the reference says where the cache is and that deleting it is safe |

The times, on the 4-core machine of the cloud session, the median of 5 runs:

| Project | Cold | Warm | |
| --- | --- | --- | --- |
| `self/`, with a `node_modules` for the measurement (227 files in the program of the core) | 2177 ms | 1439 ms | −34% |
| The starter of `init` (a small core) | 1257 ms | 1156 ms | −8% |

Changes from the plan:

- **The gain grows with the program of the core.** On the starter, most of the time of `verify` is not gate 1, so the cache saves about 100 ms. On `self/`, it saves about 740 ms, as the spec measured.
- **"writes nothing" was no longer true.** The help of `verify`, the CLI reference and `AGENTS.md` said that `verify` writes nothing. They now say that it writes no file of the project.
- **A test of two cores.** Sabotage 1 was not caught by the tests of step 1, which had one core. A test of two domains in one project now checks that each core has its own cache file, and that a type error in the second core is found after warm runs.

The sabotages:

1. The core left out of the key of the cache file → at first not caught (see above); now the test of two cores, by its count of cache files. With one shared file the verdict was still right, as TypeScript saw that the root of the program changed; what was lost was the speed, as the two domains wrote over each other's cache.
2. `verify` fails when the cache cannot be written → the guard of a cache folder that cannot be written.
3. The cache written with no `node_modules` → the guard of a project with no `node_modules`.

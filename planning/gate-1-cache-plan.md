# urn-forge plan: gate 1 remembers what it checked

This plan builds task 29 of [the CLI improvement spec](../audit/cli-improvement-spec.md), from finding C5. An agent runs `verify` after each change, and gate 1 type-checks the whole program of the core each time, also the files that did not change.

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

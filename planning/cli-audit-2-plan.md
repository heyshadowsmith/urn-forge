# urn-forge plan: the second CLI audit

This plan builds the tasks of [the second CLI improvement spec](../audit/cli-improvement-spec.md) that are plainly good, in one pull request with the implementation. The spec has 32 tasks from four agents, at 0.2.7.

Checked on `main` before the plan: D1 (`compile --out ''` deleted a `*.generated.ts` of the working directory, exit 0), D3 (an alias bomb gave `internal-error`, exit 3) and A1 (`init` with a file named `features` wrote 4 files, failed, then refused to run again) reproduce. D2 is worse than the spec says: a `*/` in the description of a definition with rules makes `compile` fail with `internal-error`, as the checks of the rules no longer parse.

## What is in

| Group | Tasks of the spec | What changes |
| --- | --- | --- |
| Data safety | 1 to 8 | An empty flag value or argument is `usage`. Text of the manifest is escaped in the comments of the generated file. One `writeAtomic` for `init`, `compile` and the cache of gate 1. `init` writes all of its files or none. Temporary files are removed only when their process is gone. `compile`'s JSON keeps the files written before a failure. An alias bomb is `manifest-shape`. A broken install is exit 3 |
| The contract and its messages | 9 to 15, 17, 18 | Gate 2 compares real paths. git gets a timeout and no prompt. `--format` is read after the value of another flag. Clearer messages for `-v`, `--help=x`, `--hlep` and lists. A usage error before the command writes its JSON with `--format json`. The help and docs of `diff --report`, `--features` and `init`. `domain` on the problems of a broken manifest. A verdict line for `compile`. `init --format json`, with the codes `init-conflict` and `package-json-invalid` |
| Speed | 19, 20, 22 (the move of the names) | Source maps off while TypeScript loads. One cache of parsed files across the domains of a `verify`. `init` no longer loads `yaml` |
| Hygiene | 24 to 29, 32 | Dead code and `noUnusedLocals`. No ignored `_pass`. A pure drift gate. Gate 2's counts as data, not a regex. A pure `summarizeDiff`. The inputs of `verify` in `verify/inputs.ts`. `URN_FORGE_DEBUG` through `CliIo.env`, and `0` is off. `.bin-*` ignored. Golden cases of the error paths that have none |

## What is out

| Task | Why |
| --- | --- |
| 16: `diff -` for stdin | A new feature that no agent asks for |
| 21: a cache of the checks module of `compile` | About 200 ms on the command that an agent runs least, for a second cache |
| 22: `--version` before tsx | About 40 ms on a command that is already fast, for a second copy of the version |
| 23: one `git cat-file --batch` | Medium risk for about 45 ms |
| 30, 31: `.gitattributes`, Windows | Windows is not a target at this time |

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | The JSON of `init` | `init_report`: `ok`, `files` (each with `status` `wrote`, `kept` or `updated`, and `path`) and `problems`. Text output keeps its lines, and a failure gains its `fix:` line, as each other command |
| 2 | New codes | `init-conflict` (a starter file exists) and `package-json-invalid`, each with a meaning, a severity and a fix in `self/` |
| 3 | A usage error before the command, with `--format json` | One object with `ok` and `problems` only, as no command is known. The help stays text |
| 4 | An alias bomb | A `manifest-shape` problem: "the manifest cannot be read as data". Anchors and aliases stay allowed |
| 5 | The version | 0.2.8: decision 2 changes `self/` |

## Build order

One commit for each group, each with its tests, each green: data safety, the contract and its messages, speed, hygiene; then the docs, the notes and the sabotages.

## What was built

| Group | Result |
| --- | --- |
| Data safety | `src/atomic.ts` writes each file of `compile`, `init` and the cache of gate 1 in one step, with temporary files named `.<name>.<pid>.<random>.tmp`; a sweep removes only those of a process that is gone. An empty flag value or argument is `usage`. `docText` escapes the text of the manifest in the comments of the generated file. `init` checks each folder of the starter before it writes, counts a folder at the path of a file as there, and removes what it wrote when a write still fails. `compile` keeps the files written before a failure in its JSON. An alias bomb is `manifest-shape`. A broken install is exit 3, with the one JSON object |
| The contract and its messages | Gate 2 compares real paths. git has a timeout of 60 s and no prompt. `--manifest --format` names the missing manifest. `-v`, `--help=x`, `--hlep` and the lists of commands have their messages. A usage error before the command is also JSON with `--format json`. The help and the docs of `diff --report`, `--features` and `init`. The problems of a broken manifest carry the domain of its header. `compile` ends with its verdict. `init --format json`, with `init_report` and the codes `init-conflict` and `package-json-invalid` in `self/`; 0.2.8 |
| Speed | TypeScript loads with the source maps of Node off. The domains of one `verify` share their parsed files: a 4-domain `verify` goes from 1900 ms to 1304 ms here, with the same verdict |
| Hygiene | No dead code, and typecheck with `noUnusedLocals`. `src/version.ts`. No ignored `_pass`. A pure drift gate. Gate 2's summary for a count. `summarizeDiff`. `verify/inputs.ts`. `URN_FORGE_DEBUG` through `CliIo.env`, and `0` is off. `.bin-*` ignored. A golden case of the inputs at an edge |

Changes from the plan:

- **D2 was worse than the spec said, and my own comment showed it.** The doc comment of `docText` first held the text `*/`, which closed the comment: the bug that `docText` fixes.
- **Task 22 is not done.** Moving the names of a manifest to a module with no import does not keep `init` from loading `yaml`: each command loads `self/` through its report, and `self/` reaches the reader of manifests. Making `self/` load on demand is more than the 22 ms is worth.
- **`noUnusedLocals` is in the typecheck script, not in `tsconfig.json`.** The test fixtures use the package's tsconfig for gate 1, so the option in the file changed their verdicts.
- **The `--format` pre-scan needed no skip.** D7 is fixed by letting the parser of the options name the option that misses its value. A skip of the value of another option changed no case, as such a value never starts with `-` and so is never `--format`; sabotage 8 showed it, and the skip is gone.
- **The message of a tsconfig that cannot be read names its shown path,** not the absolute path, which the golden case of the inputs at an edge found: the absolute path of a temporary copy differs on each run.
- **`diff` names a manifest that cannot be read,** not one that "does not compile", as `verify` and `compile` do.

The sabotages, each caught:

1. No escape of the text of the manifest → the test of `*/` in a description.
2. An empty flag value accepted → the test of `--out ''`.
3. The alias bomb not caught → its test.
4. A folder of the starter that is a file not checked → the test of `init` with a file named `features`.
5. The sweep removes the temporary file of a process that runs → the test of the writer.
6. `compile` drops its files on a failure → the test of two domains, the second blocked.
7. Gate 2 compares a resolved path with a real path → the test through a symlink. (At first, the sabotage changed both sides to the resolved path, which is consistent, and was not caught.)
8. `--format` taken before the parser names the missing value → the test of `--manifest --format`.
9. No shared parsed files → the test of the programs of one run.
10. Gate 2's count ignored → its test.

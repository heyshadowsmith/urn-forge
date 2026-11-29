# urn-forge CLI improvement spec (v0.2.7)

_Research date: 2026-11-28 · Package: `packages/urn-forge` v0.2.7 · Node v22.23.5 on Linux._

**Method.** Four research agents ran in parallel, one per domain, and none of them changed the repo. Each one:

- worked in its own scratch folder;
- ran the CLI against copies of the starter project and the `self/` project;
- re-checked every finding of the earlier v0.2.2 audit (`audit/cli-improvement-spec.md`) against the current code.

**Verification.** During synthesis, two of the most serious new claims were checked again against the source: D1 (`git ls-tree` without `-z` or `core.quotePath=false`, at `src/git.ts:29`) and D3 (`isGenerated` decides ownership by file name alone, at `src/write.ts:8`).

**Baseline.** `npx vitest run` passes 327 of 327 tests in 30 files (31.6 s). `git status` was clean when the audit finished.

Findings that more than one agent reported are merged in the backlog and cross-referenced in the detailed sections. Every finding was reproduced by running the CLI or read in the code, unless it is marked _inferred_.

---

## Executive summary

| Domain | v0.2.2 | **v0.2.7** | Verdict |
|---|---|---|---|
| A. CLI UX, ergonomics, POSIX | 6.5 | **8.5 / 10** | All 11 earlier findings are fixed or settled by a plan decision. Each command has its own options table with did-you-mean, and there is per-command help. Exit codes are 0/1/2/3. The whole report goes to stdout. `io-error` replaces stack traces, and JSON keys are stable. What is left is at the edges: empty flag values are accepted without a word, output from user config code can corrupt `--format json`, and some messages and verdicts mislead. |
| B. Architecture (FCIS) | 7 | **8 / 10** | `cli.ts` is down to 77 lines. There are five pure, unit-tested decisions (`resolveProject`, `summarizeVerify`, `planGenerated`, `planInit`, `baseContract` over a `TreeReader` port), no runtime import cycles, and `child_process` in one module only. The I/O edges still flatten errors (a blanket errno regex, `catch {}` in readers). Gate 4 still reads the disk and imports from the writer, and `init` breaks its own promise to write all of its files or none. |
| C. Startup, I/O, resources | 5 | **8 / 10** | `--help` dropped from 738 ms / 203 MB to **75 ms / 54 MB** (23 modules). `verify` on `self/` dropped from 3.1 s to 2.1 s cold, and to 1.35 s with a warm gate 1 cache. Writes of generated files are atomic and survive SIGINT. What is left: `compile` and `diff` spend more than half their time transpiling a 139 KB checks module, verify re-parses the `.d.ts` files of TypeScript and `@types` for each domain, and `init` writes in place. |
| D. Validation, portability, testability | 6.5 | **7.5 / 10** | `missing-input` covers mistyped paths. Symlinks are followed with a cycle guard, out dirs are compared through `realpath`, the YAML is strict, and the binary has end-to-end tests. Three **new silent false passes or data-loss bugs** were reproduced: gate 5 drops non-ASCII feature paths, gate 2 counts non-TS shell files without checking them, and `compile` deletes `*.generated.ts` files that other tools made. Windows is out of scope by decision, but no user doc says so. |
| **Overall** | 6.25 | **8.0 / 10** | The earlier audit's shell-layer debt is largely paid off. The highest-value work left is a small set of **correctness bugs where a check passes when it should not, or a file is lost**, and two performance wins in `compile` and `diff` (about 50% each) and in multi-domain `verify`. |

### Issues found by more than one agent

| Theme | Findings | Backlog task |
|---|---|---|
| Empty option values (`--out=`, `--config=`, `--base=`) are accepted without a word; `compile --out=` writes and deletes files in the project root | A1, D7 | 4 |
| `init` is not all-or-none: a filesystem conflict (`src` is a file, `package.json` is a folder) leaves a half-written starter that the next `init` refuses; writes are not atomic | A3, B3, D4, C5 | 5 |
| `io-error` is too coarse: packaging bugs look like user errors, messages are errno jargon, and a failed rename names the temp file and leaves it behind | B1, A3 | 7 |
| `diff` drops manifest warnings, and its verdict says "does not compile" when the manifest cannot be read | A4, D8 | 10 |
| A leading `-v` or `--verbose` gives "put -v after the command" | A5, D11 | 18 |
| `tests/fixtures/.bin-*` is not gitignored | C9, D12 | 27 |

### Earlier findings: what is still open

All other v0.2.2 findings are **fixed** (see the status tables in each domain section). These remain:

| Earlier finding | Status | Where it goes now |
|---|---|---|
| A10 diff verdict | PARTIAL | task 10 |
| B6 / B7 / B10 / B11 | PARTIAL | tasks 7, 8, 24, 5 |
| C3 transpile only to strip types | OPEN (deferred, plan decision 8) | tasks 13–14 |
| C4 cross-domain program reuse | PARTIAL | task 15 |
| C7 non-atomic writes in `init` | PARTIAL | task 5 |
| C9 compile cache enabled late | PARTIAL | task 16 |
| D4 init half-write | PARTIAL | task 5 |
| D6 CI matrix | PARTIAL | deferred |
| D10 diff warnings | PARTIAL | task 10 |
| D13 golden tests not run through the bin | PARTIAL | task 27 |
| D5 `.gitattributes` / CRLF | OPEN (deferred by decision) | deferred |
| D12 native-separator sort | OPEN (deferred by decision) | deferred |

---

## Prioritized action backlog

Each task is one atomic PR of **under 250 lines** (most are under 120). Sizes count source plus tests. "Risk" means risk to backwards compatibility and stability. Within each tier, tasks are ordered by value; a dependency is named where one exists.

### P0: false passes, data loss, unsafe defaults

| # | Task | Sources | Files | Size | Risk |
|---|---|---|---|---|---|
| 1 | **Gate 5 reads paths that git would quote.** Run `git -c core.quotePath=false ls-tree -r -z --full-tree --name-only` and split on `\0`. Throw `GitReadError` if a name still starts with `"`. Add a real-git test: remove a scenario from `features/divisão.feature` and expect `removed-scenario`. | D1 | `src/git.ts:29-32`, `tests/base.test.ts` | ~40 | Low. Projects with non-ASCII feature names may see real failures that were hidden before. |
| 2 | **`compile` removes only files it made.** A `*.generated.ts` counts as owned only when its first line starts with `// Generated by urn-forge`. Leave other files in place, in both the writer and gate 4, and optionally warn "not made by urn-forge; left in place". | D3 | `src/write.ts:8,13-19`, `src/generate/plan.ts:23`, `src/verify/drift.ts:25`, `tests/cli.test.ts` | ~35 | Low. Stale urn-forge files still carry the header, so they are still removed. |
| 3 | **Gate 2 checks what it counts.** Report `missing-input` for a shell entry that is a non-TS file or a folder with no TS sources. Count only files that `program.getSourceFile()` returns. When the core imports a configured shell file, the shell classification wins and a problem is reported. Remove duplicate files that overlapping entries reach. | D2, D5 | `src/verify/boundary.ts:17-21,58,77,113`, `src/files.ts:11`, `docs/reference/cli.md:171` | ~110 | **Medium.** Configs that pass because gate 2 checks nothing will start failing. Option: ship as a warning for one minor release. |
| 4 | **Reject empty option values.** In `parseOptions`, throw `UsageError('--<name> needs a value, not an empty string')`. Make `project.ts:31,33` use `!== undefined`. Add golden and bin rows for `compile --out=` and `verify --base=`. | A1, D7 | `src/options.ts:27-40`, `src/project.ts:31,33`, `tests/golden/usage.txt`, `tests/bin.test.ts` | ~35 | Low. Only command lines that do the wrong thing today start to exit 2. |
| 5 | **Make `init` all-or-none.** Gather facts with `lstat`: any entry at a target counts as present, and a non-folder at a parent path is a conflict. A `package.json` that cannot be read reports its real cause instead of counting as absent. `planInit` refuses with "init writes no file: src is a file, and the starter needs it as a folder". Apply by writing temp files and then renaming them, through a shared `writeAtomic`, and remove the temps on failure. Add bin tests for `src` as a file and `package.json` as a folder, each asserting that no starter file exists afterwards. | B3, D4, C5, A3 | `src/init.ts:81-95`, `src/write.ts` (extract `writeAtomic`), `tests/init-plan.test.ts`, `tests/bin.test.ts` | ~140 | Low. Only failure paths change. |
| 6 | **`init` does not overwrite the user's `package.json` intent.** Refuse a `scripts` that is not an object (today a string is spread into one key per character). Keep an existing `verify` or `compile` script and report `kept`. Refuse, or loudly report, changing `"type":"commonjs"`. | D6 | `src/init.ts:74-75`, `tests/init-plan.test.ts` | ~45 | **Medium.** The output changes for users who relied on the silent overwrite. |

### P1: error contract and machine-readable output

| # | Task | Sources | Files | Size | Risk |
|---|---|---|---|---|---|
| 7 | **Typed user I/O errors.** Add `UserIoError(op, path, cause)`, raised by the adapters (`write.ts`, `init.ts`, the feature reads in `commands/verify.ts`, the reads in `project.ts`). `cli.ts` maps only this type to `io-error`. Raw errno errors from `assets.ts` go to `internal-error` (exit 3). The message uses Node's text (`mkdir failed: EEXIST: file already exists, mkdir '…/features'`) and names the target, not the temp file. A failed rename removes its temp file. | B1, A3 | new `src/io-error.ts`, `src/cli.ts:50-54,72-75`, `src/write.ts:41-45`, `src/init.ts:93-94` | ~120 | Low. The code and exit code stay the same for real user errors; packaging bugs move from exit 1 to exit 3. |
| 8 | **Gate 4 becomes pure, and its readers stop swallowing errors.** `driftGate` takes `{ files, plan, unreadable }` instead of `outDir`. `readGenerated` treats only `ENOENT` as absent and returns any other errno as `unreadable`. `WriterFiles` also covers reads. Add the first unit test of `driftGate`. Depends on 2 (same files: land 2 first). | B2 | `src/verify/drift.ts:8,18-28`, `src/write.ts:13-29,52-59`, `src/commands/verify.ts` | ~110 | Low. |
| 9 | **Keep the user config's stdout out of the JSON object.** While the config loads in `--format json`, send `console.log/info/debug` and `process.stdout.write` to stderr, and restore them in a `finally`. Add a bin test with a config that logs: expect exactly one object on stdout. | A2 | `src/config.ts:89`, `src/project.ts:40`, `tests/bin.test.ts`, `docs/reference/cli.md` | ~40 | Low. Text mode is unchanged. |
| 10 | **`diff` shows warnings and gives the right verdict.** Pass every diagnostic to `showDiagnostics`. Choose the verdict from the codes ("a manifest cannot be read" or "does not compile"), as verify does. | A4, D8 | `src/commands/diff.ts:26,31`, `tests/golden/diff.txt` | ~20 | Low. JSON `problems[]` gains warnings, which is additive. |
| 11 | **Harden gate 5's use of git.** Give each cause its own code and fix: `git-not-found`, `not-a-repository`, and `base-unreadable` for a missing or shallow ref. Remove `GIT_DIR`, `GIT_WORK_TREE` and `GIT_INDEX_FILE` from the child environment. Reject a `--base` that starts with `-`, or pass `--end-of-options`. Also make `TreeReader.inTree` independent of call order (B8). | D9, B8 | `src/git.ts:15-27`, `src/codes.ts`, `self/` fix text, `tests/base.test.ts` | ~70 | Low. Adds codes. |
| 12 | **Config and gate edge cases.** A config getter that throws becomes `config-invalid`, not exit 3 (wrap `configProblems`). A non-finite number gives "must be a finite number". Gate 2 fails clearly when there is no core file, or the core path is a folder. Gate 3 problems name the real features path, not the literal `features`. | D11 | `src/config.ts:94`, `src/manifest.ts`, `src/verify/boundary.ts`, `src/verify/gherkin.ts:167-201` | ~60 | Low. |

### P2: performance

| # | Task | Sources | Files | Size | Expected gain | Risk |
|---|---|---|---|---|---|---|
| 13 | **In-process memo of the transpiled checks**, keyed by `sha256(source)` in `checksOf`. | C1a | `src/compile.ts:26-40` | ~15 | 100–190 ms off `diff` and `verify --base` when the checks are equal. | Low |
| 14 | **Persistent cache of the transpiled checks** in `node_modules/.cache/urn-forge/checks-<sha256(source + ts.version + VERSION)>.js`, written atomically. A warm `compile` or `diff` never loads TypeScript. Extend `tests/startup.test.ts` to assert that `typescript` is not resolved. Depends on 13. | C1b | `src/compile.ts`, `src/verify/completeness.ts` (shared `writeCache`), `tests/startup.test.ts` | ~70 | `compile` ~590 → ~280 ms; `diff` ~800 → ~330 ms (_inferred from the profile split_). | Low–Medium |
| 15 | **Share SourceFiles between domains in `verify`.** Keep one `Map<string, SourceFile>` per run, wrap the host's `getSourceFile` in both paths, and pass it through `CoreOptions`. Reuse only when the compiler options are identical. | C2 | `src/commands/verify.ts:44-52`, `src/verify/completeness.ts:70-76` | ~40 | About 300 ms and 90 MB per extra domain (measured on 2 domains). | Low–Medium; `tests/cache.test.ts` guards it |
| 16 | **Enable the V8 compile cache before tsx loads**: `await import('tsx/esm/api')` after `enableCompileCache?.()`. | C4 | `bin/urn-forge.js:3-7` | ~3 | About 8 ms (10%) on every command (measured). | Low |
| 17 | **Gate 1 cache housekeeping.** Sweep stale `*.tsbuildinfo.*.tmp` files, and prune cache files older than 30 days. | C7 | `src/verify/completeness.ts:36-53` | ~15 | Disk hygiene | Low |
| 18 | _(Optional, do it together with 14)_ **Read the base blobs through one `git cat-file --batch`** instead of about 20 spawns of `git show`. | C3 | `src/git.ts`, `src/verify/base.ts:30-38` | ~35 | About 75 ms on `--base` | Low–Medium |

### P3: UX polish, architecture hygiene, test infrastructure

| # | Task | Sources | Files | Size | Risk |
|---|---|---|---|---|---|
| 19 | **Better messages for wrong top-level arguments.** Say "put X after the command" only when X really is an option of some command. Answer `-v` with `did you mean -V`. Suggest the nearest command for a typo (`verfy`). Name the whole token for `-hx`. `--format` with no value says "needs a value". | A5, A6, D11 | `src/usage.ts:133-134`, `src/options.ts:41-50`, `src/cli.ts:13-20,32`, goldens | ~60 | Low |
| 20 | **The `usage` fix names the command's help, and the docs match the code.** The fix becomes "Run urn-forge <command> --help…". Fix `cli.md:188`. Use the placeholder `--format text|json` everywhere. | A7, A9 | `src/codes.ts:208`, `src/usage.ts:34,50,60`, `docs/reference/cli.md`, `AGENTS.md` | ~25 | Low |
| 21 | **`compile` ends with a verdict line** (`compile passed: N file(s)` or `compile failed: …`), like verify and diff. Also write "compile, verify and diff" instead of "compile and verify and diff". | A8 | `src/commands/compile.ts`, `src/options.ts:49`, `tests/golden/compile*.txt` | ~20 | Low (adds a stdout line) |
| 22 | **`diff -` reads a manifest from stdin** (POSIX guideline 13), shown as `<stdin>`. `- -` is a usage error. | A10 | `src/commands/diff.ts:17-20`, help, `cli.md` | ~30 | Low (additive) |
| 23 | **`report.ts` loads the self-harness lazily.** Inject a `ReportContract { fix, broken }`, built on first use with `await import('./self.js')`, so `init` no longer loads the compiler. | B4 | `src/report.ts:9,94,146-151`, `src/cli.ts:6-7` | ~70 | Low–Medium; `tests/self.test.ts` must still see `fix_of` used through `decide` |
| 24 | **Move `VERSION` into `assets.ts`** (memoized, no read at import time). Gate 1 stops importing from the help module. | B7 | `src/usage.ts:9`, `src/assets.ts`, `src/verify/completeness.ts:12` | ~30 | Low |
| 25 | **Structured gate summaries.** Replace the regex in `summarizeVerify` with structured outcome fields and a single `renderSummary`. Output stays byte-identical under the goldens. | B5 | `src/verify/summary.ts:47`, `src/verify/boundary.ts:114`, `src/commands/verify.ts` | ~60 | Low |
| 26 | **Move the decisions that are left out of the shell.** Pure `urnClashes`. A shared `readManifestFile` for `compileDomain` and `diffCommand`. `project()` returns a reason instead of `verify` reading `report.problems`. Hoist `cacheDir`. Hygiene: drop the dead `_pass` arguments, the dead branch at `cli.ts:42` and the unused import at `compile.ts:8`; keep one `defaultIo()`; read env through `io`. | B6, B10 | `src/project.ts`, `src/project-paths.ts`, `src/commands/{verify,diff}.ts`, `src/verify/*`, `src/cli.ts` | ~140 (split in two if needed) | Low |
| 27 | **Test infrastructure.** Add `tests/fixtures/.bin-*/` to `.gitignore`, or move temp dirs to `os.tmpdir()`. Run about 10 representative golden cases through the real bin. Add a Node `22.0.0` quick CI cell, or raise `engines`. | C9, D12, D13 | `packages/urn-forge/.gitignore`, `tests/golden.test.ts`, `.github/workflows/ci.yml` | ~50 | Low |
| 28 | **Direct tests for gates 1 and 2, and a cache port.** Pass `cache?: { read, write }` into `coreProgram`. Add focused tests over a small fixture. The help says verify writes no file except the gate 1 cache under `node_modules/.cache`. | B9 | `src/verify/completeness.ts`, `src/usage.ts:39`, `tests/` | ~90 | Low |
| 29 | **Dev scripts stop orphaning their child on a signal.** Kill the child and wait for it, then clean up. | C8 | `scripts/diff-base.mjs`, `scripts/test-tarball.mjs` | ~16 | Low (dev only) |
| 30 | **Declare the supported platforms** (Linux and macOS, Node 22 or later) in `cli.md` and the README. Probe case sensitivity on the real folder instead of guessing from the platform, and apply NFC on darwin. | D10 | `docs/reference/cli.md`, `packages/urn-forge/README.md`, `src/project.ts:27` | ~25 | Low |
| 31 | _(Larger, optional)_ **`init --format json`**, with an `init_report` and an `init-conflict` code. | A8 | `src/commands/init.ts`, `src/codes.ts:15`, `self/` | ~80 | Medium (new contract) |

### Deferred by recorded decision (no work proposed unless the scope changes)
- **Windows support** (old D5/D6/D12): `.gitattributes`, the misleading CRLF message in gate 4, a Windows CI cell, `spawnSync('npm')` without a shell, and the native-separator sort. See [`planning/cli-portability-plan.md:5`](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/planning/cli-portability-plan.md?plain=1#L5) (removed; link is to history). Task 30 at least makes the scope visible to users.
- **Answering `--help` before tsx registers** (C6): about 75 → 35 ms, but it works against the "TS sources, no build step" convention.
- **Exit 1 for a stdout write failure** (A11 in v0.2.2): a deliberate choice ([`planning/cli-trust-plan.md:23`](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/planning/cli-trust-plan.md?plain=1#L23), removed; link is to history).

### Suggested sequencing
1. **Sprint 1 (P0):** 1, 2, 4 (one day, all Low risk). Then 5 and 3. Then 6, with a changelog note.
2. **Sprint 2 (P1):** 7, then 8, then 9, 10 and 11 in parallel, then 12.
3. **Sprint 3 (P2):** 16 (trivial), then 13, then 14, then 15, then 17.
4. **Ongoing:** P3 in any order. 23 and 24 make each other easier; 27 should come before more output-contract changes.

---

## Detailed findings by agent

### Domain A: CLI UX, ergonomics and POSIX compliance (8.5 / 10)

**What works:**
- **Options:** each command has its own options table (`src/options.ts:8-13`). A foreign flag is named, with the command it belongs to, and a typo gets a did-you-mean. A repeated flag is refused.
- **Help:** `<cmd> --help`, `<cmd> -h` and `help <cmd>` all work.
- **`--format`:** the pre-scan stops at `--`.
- **Streams:** the whole report and the verdict go to stdout. Only usage errors, internal errors and write failures go to stderr.
- **Errors:** an I/O error gives `io-error` and exit 1. An internal failure gives exit 3, with the stack only under `URN_FORGE_DEBUG`.
- **JSON keys:** `EMPTY_REPORT` keeps them stable.
- **Stdout failures:** `/dev/full` gives one line. EPIPE and a closed stdout stay quiet.
- **Colour and TTY:** no colour or TTY-dependent behaviour anywhere, so output is identical in a pipe.

#### Status of the earlier findings
| ID | Title | Status | Evidence |
|---|---|---|---|
| A1 | Foreign subcommand flags ignored | FIXED | `options.ts:8-13,43-49`; `compile --base main` gives exit 2, "--base is not an option of compile; it is an option of verify" |
| A2 | Stack trace, exit 1, broken JSON | FIXED | `cli.ts:45-67`; `compile --format=json --out <file>/x` gives one object with `io-error`, exit 1 |
| A3 | No per-command help | FIXED | `usage.ts:15-63,104-108,120-125` |
| A4 | Output split across streams | FIXED | `report.ts:68-75`; a failing verify has the whole report on stdout and an empty stderr |
| A5 | `--format` pre-scan ignores `--` | FIXED | `cli.ts:13-20`, `usage.ts:134` |
| A6 | Usage error dumps the full usage | FIXED | `usage.ts:80-84,110-112`, `options.ts:41-58` |
| A7 | JSON keys vary by error path | FIXED | `report.ts:34-38,91` |
| A8 | Gaps in the help | FIXED (minor: the `--format` placeholder, see A9) | `usage.ts:65-77` |
| A9 | No `-V`, trailing args ignored | FIXED (short options declined, [`cli-ergonomics-plan.md:33`](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/planning/cli-ergonomics-plan.md?plain=1#L33)) | `usage.ts:127-132` |
| A10 | Misleading path messages and verdicts | PARTIAL (the diff verdict is still wrong, A4) | `report.ts:107-119`, `commands/verify.ts:37` |
| A11 | Stdout write errors crash | FIXED (exit 1 by decision) | `bin/urn-forge.js:11-17` |

#### A1. Empty option values are accepted without a word → task 4
- **File:line:** `src/project-paths.ts:49` (`resolve(at.cwd, '')` is cwd); `src/project.ts:31,33` (a truthiness test, so `''` falls back to the default config); `src/commands/verify.ts:59`; `src/options.ts:27-40` (no non-empty check).
- **Anti-pattern:** three different behaviours for `''`, and none of them is an error. The common trigger is an unset shell variable (`--out="$OUT"`).
- **Reproduction:** `compile --out=` writes `domain.generated.ts` into the project root and exits 0. With `stale.generated.ts` present, it also **removes** that file (D7). `verify --base=` gives `base-unreadable`. `verify --features=` scans the whole project. `verify --config=` silently uses the default.
- **Remediation:** in `parseOptions`: `if (token.kind === 'option' && token.value === '') throw new UsageError(\`--${token.name} needs a value, not an empty string\`)`. Use `!== undefined` in `project.ts`. Add goldens.
- **Risk:** Low. **Size:** ~35.

#### A2. Output from the user's config breaks the "one JSON object on stdout" contract → task 9
- **File:line:** `src/config.ts:89` (`await import(pathToFileURL(path).href)` with the real `console`); the contract is stated at `docs/reference/cli.md:41`.
- **Reproduction:** with `console.log("hello from config")` in the config, `compile --format json` prints `hello from config` and then the JSON object. `JSON.parse(stdout)` throws.
- **Remediation:** a `withStdoutToStderr(on, f)` wrapper around the config import, enabled when `format === 'json'`, restoring `process.stdout.write` and `console.log/info/debug` in a `finally`. Add a bin test and a sentence in `cli.md`.
- **Risk:** Low. **Size:** ~40.

#### A3. `io-error` messages are errno jargon, and a failed `init` leaves a half-written project → tasks 7 and 5
- **File:line:** `src/cli.ts:50-53` (`${syscall} failed: ${code}`); `src/init.ts` (the write loop).
- **Reproduction:** after `touch features`, `init` prints `features error io-error mkdir failed: EEXIST` and exits 1. Four starter files are already written, and running `init` again refuses with "these exist already".
- **Remediation:** build the message from `error.message`, and refuse parent-path conflicts before any write (see B3 and D4).
- **Risk:** Low. **Size:** ~3 for the message, and the rest under task 5.

#### A4. The diff verdict blames compilation when a manifest cannot be read → task 10
- **File:line:** `src/commands/diff.ts:31`.
- **Reproduction:** `diff domain.manifest.yaml nope.yaml` prints `manifest-unreadable … does not exist`, then `diff failed: a manifest does not compile`.
- **Remediation:** choose the verdict as `commands/verify.ts:37` does: `some(x => x.code === 'manifest-unreadable') ? 'a manifest cannot be read' : 'a manifest does not compile'`.
- **Risk:** Low. **Size:** ~2 plus goldens.

#### A5. Wrong top-level arguments get misleading messages → task 19
- **File:line:** `src/usage.ts:133-134`; `src/options.ts:41-50`.
- **Reproduction:**
  - `urn-forge -v` and `urn-forge --verbose` print "put -v after the command" (no command takes `-v`).
  - `urn-forge -- verify` prints "put -- after the command".
  - `urn-forge verfy` prints "unknown command verfy", with no suggestion.
  - `compile -hx` prints "unknown option -h".
- **Remediation:**
  - Say "put X after the command" only when X is a key of some command's options. Keep a static name list so `node:util` stays out of the fast path.
  - Answer `-v` with "did you mean -V".
  - Export `nearest` for a command did-you-mean.
  - Report the whole token for a short group.
- **Risk:** Low. **Size:** ~40.

#### A6. `--format` with no value says `must be text or json, not ""` → task 19
- **File:line:** `src/cli.ts:16` (`args[i + 1] ?? ''`), `:32`.
- **Remediation:** return `undefined` when the value is missing or starts with `-`, and throw `UsageError('--format needs a value: text or json')`.
- **Risk:** Low. **Size:** ~5.

#### A7. The `usage` fix in JSON points to the global help, while text mode points to the command's help → task 20
- **File:line:** `src/codes.ts:208` compared with `src/usage.ts:82`.
- **Remediation:** the fix says "Run urn-forge <command> --help, and call the command with the options that it shows". Update `AGENTS.md:211`, `cli.md:55` and the goldens.
- **Risk:** Low. **Size:** ~3 plus docs.

#### A8. Commands end their output differently → tasks 21 and 31
- **File:line:** `src/commands/compile.ts:11,13,23` (no verdict line); `src/commands/init.ts:14-20` (a free-form refusal with no code, no fix and no JSON mode); `src/options.ts:49` ("compile and verify and diff").
- **Remediation:** add `compile passed: N file(s)` and `compile failed: …`. Separately, and optionally, add `init --format json` with an `init-conflict` code.
- **Risk:** Low for the compile line; Medium for init JSON. **Size:** ~20 and ~80.

#### A9. Doc drift → task 20
- **File:line:** `docs/reference/cli.md:188` still says the full usage shows on a text usage error. `src/usage.ts:34,50,60` uses `--format <format>` while the synopsis uses `text|json`, and so does `AGENTS.md:186-189`.
- **Remediation:** fix the sentence and unify on the placeholder `text|json`.
- **Risk:** Low. **Size:** ~6.

#### A10. `diff` has no stdin operand (`-`) → task 22
- **File:line:** `src/commands/diff.ts:17-20`.
- **Reproduction:** `diff - domain.manifest.yaml` reports a missing file named `-`.
- **Remediation:** `path === '-' ? readFileSync(0, 'utf8') : …`, shown as `<stdin>`, with `- -` rejected.
- **Risk:** Low (additive). **Size:** ~20.

_Verified with no action needed: `<cmd> --help` wins over other arguments (as in git and npm); `verify | head -1` and `--version >&-` are quiet._

---

### Domain B: architectural integrity and FCIS (8 / 10)

#### Core and shell map
| Class | Modules |
|---|---|
| Pure core | `manifest`, `model`, `rules`, `compile` (uses `transpileModule` and `new Function` on purpose), `diagnostics`, `codes`, `urn`, `cel/*`, `generate/{code,emit-cel,runtime,plan}`, `diff/*`, `gherkin/{patterns,cells}`, `verify/{gherkin,contract,summary,gate-rules,base,types}`, `project-paths`, `init#planInit`, `config#configProblems` |
| Core with I/O inside | `verify/drift` (reads the out dir through `write.ts`), `verify/completeness` (tsc over real paths, and writes the cache), `verify/boundary` (tsc, `filesUnder`, `existsSync`) |
| Shell adapters | `git` (the only `execFileSync`), `write`, `files`, `assets`, `config#loadConfig`, `project`, `ts` (lazy `require`), `usage` (reads `package.json` at import time) |
| Shell: commands and presentation | `bin/urn-forge.js`, `entry`, `cli`, `options`, `report`, `commands/*`, `init#initProject`, `self` |

**I/O inventory:**
- **fs writes:** only `write.ts:41-45`, `init.ts:93-94` and `completeness.ts:43-52,67`.
- **`child_process`:** only `git.ts:15`.
- **`process.exit`:** only in the bin.
- **Not present:** `Date.now`, `Math.random`, network calls.

#### Status of the earlier findings
| ID | Title | Status | Evidence |
|---|---|---|---|
| B1 | Runtime import cycles through `self.ts` | FIXED | `self/core.ts:3-13` imports only pure modules; the scan finds 0 runtime cycles (one harmless type-only cycle, `cel/check ↔ cel/functions`) |
| B2 | Presentation in the entrypoint | FIXED | `report.ts`; `cli.ts` has 77 lines |
| B3 | Verify policy in the handler | FIXED (residue: B5) | `verify/summary.ts:25-60` |
| B4 | `project()` mixes concerns | FIXED | `project-paths.ts:37-80`, `project.ts:47-52` |
| B5 | Git hard-wired | FIXED (residue: B8) | `TreeReader` port at `verify/base.ts:9-20`, `tests/base.test.ts` |
| B6 | Unexpected I/O errors escape | FIXED for the contract, PARTIAL at the sites | `cli.ts:50-67` (B1 below) |
| B7 | Drift and writer duplicate the plan | PARTIAL | they share `generate/plan.ts`, but drift still reads the dir (B2 below) |
| B8 | Mutable `report.domain` | FIXED | `report.ts:45-104` |
| B9 | Core pulls in Cucumber | FIXED | only `gherkin/steps.ts:20` imports it |
| B10 | Hidden asset reads | PARTIAL | `VERSION` is read at import time (B7 below) |
| B11 | `initProject` interleaves plan and writes | PARTIAL | pure `planInit`, but gathering and applying are not all-or-none (B3 below) |

#### B1. The errno → `io-error` catch-all is too coarse, and the adapters throw raw errors → task 7
- **File:line:** `src/cli.ts:50-54,72-75` (`isSystemError` = `/^E[A-Z]+$/`); raw throws at `assets.ts:19,35-36`, `commands/verify.ts:52`, `write.ts:41-45`, `init.ts:93-94`.
- **Evidence:**
  - With a folder at `gen2/domain.generated.ts`, `compile --out gen2` prints `gen2/.domain.generated.ts.3118.tmp error io-error rename failed: EISDIR`. It names the temp file, and the temp file is left behind.
  - _Inferred:_ a missing package asset would surface as a user error with exit 1.
- **Remediation:** a `UserIoError(op, path, cause)` raised only by user-path adapters, which `cli.ts` matches by `instanceof`. Asset errors go to `internal-error`. A failed rename removes its temp file.
- **Risk:** Low. **Size:** ~120.

#### B2. Gate 4 reads the filesystem, depends on `write.ts`, and its readers swallow every error → task 8
- **File:line:** `src/verify/drift.ts:8,18-28`; `src/write.ts:13-19` (`catch {}`), `:22-29` (`.catch(() => undefined)`), `:52-59` (the `WriterFiles` port is bypassed for reads).
- **Evidence:** with a folder at `gen2/domain.generated.ts`, verify says "the generated file does not exist; run urn-forge compile", and compile then fails with EISDIR. No unit test of `driftGate` exists.
- **Remediation:**
  ```ts
  export function driftGate(input: { outDir: string; files: readonly GeneratedFile[]; plan: readonly PlanEntry[];
    unreadable: readonly { name: string; message: string }[]; show: (p: string) => string }): GateOutcome
  export async function readGenerated(dir, files, fs = NODE_FILES):
    Promise<{ existing: Map<string, string>; unreadable: { name: string; error: NodeJS.ErrnoException }[] }>
  // ENOENT only means absent
  ```
- **Risk:** Low. **Size:** ~110.

#### B3. `init` is not all-or-none → task 5
- **File:line:** `src/init.ts:81` (`exists` means "`readFile` succeeded"), `:89`, `:92-95`. The promise is stated at `init.ts:51` and `usage.ts:19`.
- **Evidence:** with a folder named `package.json`, `init` exits 1 with `open failed: EISDIR`, after writing 10 starter files.
- **Remediation:** `type Presence = 'absent' | 'file' | { error: string }`, gathered with `lstat`. `planInit` refuses any presence that is not a file. Apply through temp files and renames, and remove the temps on failure.
- **Risk:** Low. **Size:** ~90 (merged into task 5).

#### B4. `report.ts` depends statically on the self-harness and the whole compiler → task 23
- **File:line:** `src/report.ts:9,94,146-151`; `src/cli.ts:6-7`.
- **Evidence:** the static closure of `report.ts` includes `self/core.ts`, the generated harness, `rules`, `manifest`, `model`, `cel/*`, `generate/*` and `diff/*`. `init` loads all of it (_inferred_ cost, not timed).
- **Remediation:** `interface ReportContract { fix(code, severity, command?): string; broken(definition, value): string | undefined }`, injected, with a lazy `await import('./self.js')`.
- **Risk:** Low–Medium. **Size:** ~70.

#### B5. `summarizeVerify` rewrites gate 2's summary with a regex → task 25
- **File:line:** `src/verify/summary.ts:47` depends on the wording at `src/verify/boundary.ts:114`. `verify-domains.txt` shows `FAIL … 0 problem(s); 1 shown under …`: pass and fail are decided before the dedupe, implicitly.
- **Remediation:** structured `detail` and `shownElsewhere` fields, one `renderSummary`, and the pass/fail rule stated in `summary.ts`.
- **Risk:** Low. **Size:** ~60.

#### B6. Decisions and duplicates left in the shell → task 26
- **File:line:**
  - `commands/verify.ts:32,37` chooses the verdict by reading back `report.problems`.
  - `:20-25` (the `features()` policy mixed with `existsSync`).
  - `:47-48` (the cache dir is computed inside the loop).
  - `project.ts:84-98` (the URN clash check reports through `Report`).
  - `commands/diff.ts:17-28` repeats `project.ts:65-75`.
- **Remediation:** pure `urnClashes`, a shared `readManifestFile`, and `project()` returning a reason.
- **Risk:** Low. **Size:** ~100.

#### B7. `VERSION` is read at import time, and gate 1 imports it from the help module → task 24
- **File:line:** `src/usage.ts:9`; `src/verify/completeness.ts:12,38`.
- **Remediation:** a memoized `version()` in `assets.ts`, and a lazy `usage()`.
- **Risk:** Low. **Size:** ~30.

#### B8. `TreeReader.inTree` depends on call order → task 11
- **File:line:** `src/git.ts:24,27` (`relative(real(top ?? ''), …)`). It is latent: `baseContract` calls `root()` first.
- **Remediation:** resolve `root()` inside `inTree`, or make `gitTree(cwd)` return `TreeReader | { notRepository: true }`.
- **Risk:** Low. **Size:** ~15.

#### B9. Gates 1, 2 and 4 have no unit tests, and gate 1 writes a cache from inside the gate → task 28
- **File:line:** `src/verify/completeness.ts:43-52,67,92`; `boundary.ts:47-115`; `drift.ts:18`. The help at `usage.ts:39` says verify "writes no file of the project".
- **Remediation:** a `cache?: { read, write }` port, focused fixture tests, and reworded help.
- **Risk:** Low. **Size:** ~80.

#### B10. Small hygiene issues → task 26
- **Dead `_pass` arguments:** `completeness.ts:137`, `boundary.ts:48`, `contract.ts:81`; and `drift.ts:27` overwrites a fresh outcome.
- **Unreachable branch:** `cli.ts:42`.
- **Default io written twice:** `entry.ts:9` and `cli.ts:23`.
- **Ambient env read:** `cli.ts:66`.
- **Unused import:** `DomainConfig` in `compile.ts:8`.
- **Module-level `lineOf` memo:** `report.ts:123`.

**Size:** ~40. **Risk:** Low.

_Accepted as designed: `decide()` calls inside the core gates (dogfooding; `InternalContractError` gives exit 3); `compileManifest` using `new Function`; gates 1 and 2 taking real paths because tsc requires them._

---

### Domain C: startup latency, I/O streaming and resources (8 / 10)

#### Measurements
All numbers are warm-cache medians of 5–11 runs on 4 vCPU, with about ±15% noise from concurrent agents.

| Command | v0.2.7 wall | v0.2.7 RSS | Modules | v0.2.2 |
|---|---|---|---|---|
| `node -e 0` | 25 ms | 36 MB | – | 22 ms |
| `--help` | **75 ms** (cold tsx cache 160) | 54 MB | 23 | 738 ms / 203 MB / 345 |
| `--version` | 70 ms | 54 MB | 23 | 724 ms |
| `init` (empty dir) | 125 ms | 63 MB | 123 | – |
| `compile` self/ (unchanged) | **586 ms** | 139 MB | 131 | 1034 ms / 221 MB |
| `diff self self` | 797 ms | 147 MB | 126 | 1132 ms |
| `verify` self/ (cold gate 1) | **2123 ms** | 241 MB | 165 (no `@cucumber/cucumber`) | 3110 ms / 415 MB / 346 |
| `verify --base HEAD` | 2331 ms | 253 MB | – | 3584 ms |
| `verify` self/ copy, cache warm / cold | 1354 / 2117 ms (−36%) | 218 / 242 MB | – | – |
| `verify`, 2-domain starter | 1620 ms | 321 MB | – | – |

**Profiles:**
- **`compile`:** `checksOf` takes 368 ms, of which `transpileModule` is 244 ms; urn-forge's own code is about 35 ms.
- **`diff`:** `checksOf` takes 523 ms.
- **`verify`:** 1613 of 2190 ms is in TypeScript (`getPreEmitDiagnostics` 929 ms, `createProgram` 423 ms); `boundaryGate` takes 32 ms.

**Robustness checks:**
- SIGINT at 8 offsets during `compile` never left a partial file or a `.tmp`.
- Three concurrent cold gate 1 runs left one valid cache file.
- SIGINT and SIGTERM give exit 130 and 143.
- git is spawned synchronously and is never orphaned.

#### Status of the earlier findings
| ID | Title | Status | Evidence |
|---|---|---|---|
| C1 | `--help` loads TS and Cucumber | FIXED | 23 modules; guarded by `tests/startup.test.ts` |
| C2 | TS through the ESM→CJS path | FIXED | lazy `createRequire` Proxy in `src/ts.ts` |
| C3 | compile and diff load TS only to strip types | OPEN (plan decision 8) | `compile.ts:27` (C1 below) |
| C4 | Gate 2 rebuilds the program | FIXED (one domain), PARTIAL (across domains) | `boundary.ts:29-37` (C2 below) |
| C5 | No incremental gate 1 cache | FIXED | `completeness.ts:36-91` |
| C6 | `lineOf` re-parses | FIXED | `report.ts:122-135` |
| C7 | Non-atomic writes | PARTIAL | `write.ts:58-71` is atomic, `init.ts:92-95` is not (C5 below) |
| C8 | Dev scripts leak temp dirs | FIXED (new gap: C8 below) | signal handlers in both scripts |
| C9 | No V8 compile cache | PARTIAL | enabled after the tsx import is hoisted (C4 below) |

#### C1. compile, diff and verify --base transpile a 139 KB checks module, with no memo → tasks 13 and 14
- **File:line:** `src/compile.ts:26-29` (`checksOf`), `:37-40`; callers `commands/diff.ts:25` and `verify/base.ts:32`.
- **Evidence:**
  - Transpiling is 244 of 619 ms in compile, 386 of 806 ms in diff, and 392 ms against 262 ms in `verify --base`.
  - A second in-process compile of the same text still costs 166 ms.
  - Neither esbuild nor `module.stripTypeScriptTypes` accepts this source as it is.
- **Remediation:** (a) a memo keyed by `sha256(source)`; (b) a persistent JS cache keyed by source hash, TS version and urn-forge version, so a warm compile never loads TS; (c) optionally, emit checks only for the definitions that rule parameters reach.
- **Gain:** about 100–190 ms from (a). (b) takes compile from ~590 to ~280 ms and diff from ~800 to ~330 ms (_inferred_).
- **Risk:** Low, and Low–Medium for (b). **Size:** ~15 and ~70.

#### C2. Multi-domain verify re-parses the lib and `@types` files for each domain → task 15
- **File:line:** `src/commands/verify.ts:44-52`; `src/verify/completeness.ts:70-76`.
- **Evidence:** 189 files (~5.1 MB of `.d.ts`) are parsed per domain. `createSourceFile` takes 673 ms over 2 domains. Wall time grows from 1361 to 1620 ms, and RSS from 232 to 321 MB.
- **Remediation:** one shared `Map<string, SourceFile>` per run, wrapping `getSourceFile`, used only when the compiler options are identical.
- **Gain:** about 300 ms and 90 MB per extra domain.
- **Risk:** Low–Medium. **Size:** ~40.

#### C3. `verify --base` spawns git about 20 times → task 18 (optional)
- **File:line:** `src/git.ts:13-18`, `src/verify/base.ts:30-38`.
- **Evidence:** `execFileSync` takes 90 ms. 17 runs of `git show` take 42 ms against 3 ms for one `cat-file --batch`.
- **Gain:** about 75 ms. **Risk:** Low–Medium. **Size:** ~35.

#### C4. The V8 compile cache is enabled after tsx and esbuild are compiled → task 16
- **File:line:** `bin/urn-forge.js:3-7` (the static `import 'tsx/esm/api'` is hoisted).
- **Evidence:** with a dynamic import after `enableCompileCache()`, `--help` went from 75 to 68 ms and from 76 to 67 ms (11 runs each).
- **Remediation:** `const { register } = await import('tsx/esm/api');`.
- **Risk:** Low. **Size:** ~3.

#### C5. `init` writes in place, including over an existing `package.json` → task 5
- **File:line:** `src/init.ts:92-95`.
- **Remediation:** a shared `writeAtomic(path, text)` extracted from `write.ts`.
- **Risk:** Low. **Size:** ~20.

#### C6. The rest of `--help` time is tsx registration → deferred
- **Detail:** `--help` at 75 ms is the floor of `register()` alone (76 ms). Answering before `register()` from plain JS would save about 40 ms (_inferred_), but it works against the "no build step" convention.

#### C7. Gate 1 cache housekeeping → task 17
- **File:line:** `src/verify/completeness.ts:36-53`.
- **Gaps:** stale `.tmp` files are not swept; old keys (from a version bump, a moved checkout or a renamed core) are never pruned; and the cache is off when dependencies are hoisted in a monorepo. The last one is a design decision.
- **Risk:** Low. **Size:** ~15.

#### C8. Dev scripts orphan their running child on SIGTERM → task 29
- **File:line:** `scripts/diff-base.mjs:32-38,55`; `scripts/test-tarball.mjs:21-27,34`.
- **Evidence:** after SIGTERM to `diff-base.mjs`, the parent exited 143 and the child kept running.
- **Remediation:** `child?.kill(signal)` and wait for its `close`, then clean up.
- **Risk:** Low. **Size:** ~16.

#### C9. `tests/fixtures/.bin-*` is not gitignored → task 27
- **Detail:** this was observed in `git status` during a concurrent test run. Add the pattern to `.gitignore`, or use `os.tmpdir()`.

_Considered and not recommended:_
- **Streaming I/O:** the 73 KB manifest is read in 0.11 ms, YAML needs the whole document, and the JSON report is about 1.2 KB.
- **Loading `yaml` through `require`:** it saves only about 5–10 ms.
- **The `ts` Proxy overhead:** too small to measure.

---

### Domain D: input validation, cross-platform resilience and testability (7.5 / 10)

#### Test suite run
`npx vitest run` passes **327 of 327 tests in 30 files**, in 31.6 s (98 s of user CPU). No `it.fails` is still pending, and the working tree stayed clean.

#### Coverage gaps
| Behaviour | Tested? | Where |
|---|---|---|
| `--version`, `--help`, unknown command or option through the real bin (exit, stdout and stderr each asserted) | yes | `bin.test.ts:61-81` |
| EPIPE and an unwritable stdout | yes | `bin.test.ts:106,168` |
| One JSON object, on success and on a usage error | yes | `bin.test.ts:96` |
| Missing shell or features path, symlinked shell folder | yes | `bin.test.ts:114-144` |
| io-error (ENOTDIR), out-dir clash through a symlink | yes | `bin.test.ts:159,177` |
| Internal error gives exit 3 | yes | `internal-error.test.ts` |
| Gate 5: outside a repo, a bad ref, a git read error | yes (fake `TreeReader`) | `base.test.ts` |
| Golden text and JSON of every command | yes, **in-process `main()`, not the bin** | `golden.test.ts:32-41` |
| Gate 5 with a non-ASCII feature path in real git | **no** | D1 |
| Gate 2 with a non-TS or empty shell, or a shell file that the core imports | **no** | D2 |
| Overlapping shell entries | **no** | D5 |
| `compile` removing a foreign `*.generated.ts` | **no** | D3 |
| `init` partial write (EEXIST, ENOTDIR, EISDIR) | **no** | D4 |
| `init` overwriting scripts or `type` | **no** | D6 |
| Empty flag values | **no** | D7 |
| `diff` dropping warnings | **no** | D8 |
| git missing from PATH, or `GIT_DIR` set | **no** | D9 |
| EACCES or EPERM | **no** (the sandbox runs as root) | – |
| Windows, CRLF generated files | no (out of scope by decision) | – |

#### Status of the earlier findings
| ID | Title | Status | Evidence |
|---|---|---|---|
| D1 | Missing path empties a gate; symlinks skipped | FIXED (residual gaps, D2 below) | `boundary.ts:62-64`, `commands/verify.ts:20-24`, `files.ts:10-21` |
| D2 | Out-dir clash through a symlink or a case difference | FIXED (case handling is a platform guess, D10) | `project.ts:18-28` |
| D3 | fs errors as stack traces | FIXED | `cli.ts:51-67`, `report.ts:113-119` |
| D4 | `init` with a bad package.json | FIXED for JSON; half-write remains (D4 below) | `init.ts:59-69,92-95` |
| D5 | No `.gitattributes`; CRLF fails gate 4 | OPEN (deferred) | `drift.ts:22-24` still says "not current" at line 1 |
| D6 | CI on ubuntu and Node 22 only | PARTIAL | `ci.yml:31-36` adds macOS/22 and ubuntu/24; no Windows |
| D7 | Foreign flags accepted | FIXED | `options.ts:9-14,54-58` |
| D8 | Repeated flags, help, `-v` | FIXED (the `-v` message is odd: A5) | `options.ts:35-40` |
| D9 | Promise default export | FIXED | `config.ts:58-60` |
| D10 | `diff` lines, paths, warnings | PARTIAL (warnings still dropped) | `commands/diff.ts:26` |
| D11 | Non-JSON YAML | FIXED | one `manifest-shape` problem each, empty stderr |
| D12 | Features sorted by native path | OPEN (deferred) | `commands/verify.ts:24` |
| D13 | No end-to-end test of the bin | PARTIAL | `tests/bin.test.ts` (303 lines) is new; goldens are still in-process; `.bin-*` is not ignored |

#### D1. Gate 5 drops base `.feature` files whose paths git quotes, so a removed scenario passes → task 1
- **File:line:** `src/git.ts:29` (`ls-tree` without `-z` or `core.quotePath=false`; re-checked during synthesis); `src/verify/base.ts:34` (`endsWith('.feature')` fails on `.feature"`).
- **Reproduction:** in three repos, each with a scenario committed and then deleted, `verify --base HEAD` gives:
  - `split.feature`: FAIL, exit 1.
  - `my split.feature`: FAIL, exit 1.
  - `divisão.feature`: **PASS** with "verify passed (gates 1, 2, 3, 4, 5)", exit 0.

  `git ls-tree` prints `"features/divis\303\243o.feature"`.
- **Remediation:** `git -c core.quotePath=false ls-tree -r -z …`, split on `\0`, and throw if a name still starts with `"`.
- **Risk:** Low. **Size:** ~40.

#### D2. Gate 2 counts but never checks some shell files → task 3
- **File:line:** `src/files.ts:11` (a path given directly is returned whatever its extension); `src/verify/boundary.ts:17,21,58,77,113`.
- **Reproduction** (with a shell file that calls the core directly):

  | Shell | Result |
  |---|---|
  | `src/shell/app.ts` (control) | FAIL, 1 problem |
  | `src/shell/app.js` | PASS, "0 shell file(s)", verify passed |
  | `['src/shell/app.js']` | PASS, "1 shell file(s): 0 problem(s)" |
  | `['AGENTS.md']` | PASS, "1 shell file(s)" |
  | An empty folder | PASS |
  | A core that does `import type {} from './shell/app.js'` | PASS, "2 core file(s), 0 shell file(s)" |

- **Remediation:** `missing-input` for a shell entry with no TS sources; count only the files that tsc loaded; a configured shell file stays shell, and a core that imports it is reported.
- **Risk:** Medium (intended new failures; warn first if desired). **Size:** ~85.

#### D3. `compile` deletes any `*.generated.ts` in the out dir, including files that other tools made → task 2
- **File:line:** `src/write.ts:8` (`isGenerated` matches by name; re-checked during synthesis), `:13-19,64-67`; `src/generate/plan.ts:23`; `src/verify/drift.ts:25`.
- **Reproduction:** after `echo "// from graphql-codegen" > src/graphql.generated.ts`, `compile --out src` prints `removed src/graphql.generated.ts` and exits 0.
- **Remediation:** treat a file as owned only when its first line starts with `// Generated by urn-forge` (the header is emitted at `src/generate/code.ts:325`). No `.sql` file is generated yet, so add a `-- Generated by urn-forge` header when the SQL emitter lands.
- **Risk:** Low. **Size:** ~35.

#### D4. `init` writes part of the starter and then fails, and a retry is refused → task 5
- **Reproduction:** after `touch src`, `init` prints `src io-error mkdir failed: EEXIST`, having written 7 files. After `rm src`, `init` refuses with "these exist already". After `mkdir package.json`, `init` fails with EISDIR, having written 10 files.
- **Remediation:** see B3 (`lstat` presence, refusal in the plan, temp files and renames).
- **Risk:** Low.

#### D5. Overlapping shell entries are counted twice → task 3
- **File:line:** `src/verify/boundary.ts:58` (no dedup across entries; a fresh `seen` set per `filesUnder`).
- **Reproduction:** `shell: ['src/shell', 'src/shell/app.ts', './src/shell/']` gives "3 shell file(s): 1 problem(s); 2 shown under urn:app:starter", in a project with only one domain.
- **Remediation:** `[...new Set(options.shell.flatMap(sourcesUnder))]`.
- **Risk:** Low. **Size:** ~18.

#### D6. `init` overwrites the user's scripts and module type, and mangles a non-object `scripts` → task 6
- **File:line:** `src/init.ts:74-75`.
- **Reproduction:**
  - `{"scripts":{"verify":"eslint . && tsc"}}` becomes `"verify":"urn-forge verify"`.
  - `"type":"commonjs"` becomes `"module"`.
  - `{"scripts":"build"}` becomes `{"0":"b","1":"u",…}`.
- **Remediation:** refuse a non-object `scripts`, keep and report existing scripts, and refuse or report a type change.
- **Risk:** Medium. **Size:** ~45.

#### D7. Empty flag values → task 4 (same as A1)
- **Extra reproduction:** with `stale.generated.ts` in the project root, `compile --out ''` removes it.
- **Mismatch:** the config validator already rejects `''` (`config.ts:42`), so the CLI and the config disagree.

#### D8. `diff` drops manifest warnings → task 10
- **File:line:** `src/commands/diff.ts:26` (`.filter((x) => x.severity === 'error')`).
- **Reproduction:** `compile` shows a `deprecated-use` warning on the booking fixture, and `diff` of the same manifest shows none.

#### D9. Gate 5 runs git with no protection → task 11
- **File:line:** `src/git.ts:15` (inherits `process.env`), `:24,28`.
- **Reproduction:**
  - `PATH=/nonexistent … --base HEAD` gives `git rev-parse failed: ENOENT` with the fix "Fetch the base ref", which is wrong.
  - Outside a repo, the same wrong fix is given.
  - `GIT_DIR=.git` with a project in a subfolder gives "not in a git repository". The effect on hooks and `rebase --exec` is _inferred_.
  - `--base=--output=/tmp/x` is refused by `rev-parse` today (verified safe).
- **Remediation:** separate codes, a scrubbed git environment, and `--end-of-options` or rejecting a leading `-`.
- **Risk:** Low. **Size:** ~45.

#### D10. Unsupported platforms are not declared, and the case-folding guess can be wrong → task 30
- **File:line:** `packages/urn-forge/package.json:7-9`; the docs; `src/project.ts:27` (lower-case by platform, no NFC).
- **_Inferred:_** false clashes on a case-sensitive APFS volume, and missed clashes on a casefold ext4 mount.
- **Risk:** Low. **Size:** ~25.

#### D11. Smaller validation and message issues → task 12 (and task 19 for `-v`)
- **Gate 3 labels:** problems are filed against the literal `features` (`src/verify/gherkin.ts:167,175,189,201`).
- **Throwing config getter:** gives exit 3 instead of `config-invalid` (`config.ts:94`).
- **Out-of-range numbers:** `1e400` or `.nan` gives "minimum: null is not a number".
- **No core file:** `--core nope.ts` gives gate 2 PASS with 0 core files, and `--core src` says "does not exist".
- **`-v`:** "put -v after the command".

#### D12. Testability hygiene → task 27
- **`.bin-*` debris:** `tests/bin.test.ts:27,34` creates `tests/fixtures/.bin-*`, which is not gitignored.
- **Goldens never run through the bin:** `golden.test.ts:32-37`.
- **Node floor untested:** `engines: >=22`, but CI tests only the latest 22.x and 24.x.
- **Size:** ~40.

# urn-forge CLI improvement spec

- **Scope:** `packages/urn-forge` (bin, src, tests, scripts), the root `scripts/`, and `.github/workflows`.
- **Date:** 2026-11-29.
- **Baseline:** urn-forge 0.2.7, Node 22.23.5, Linux. Vitest: 30 files, 327 tests passing.
- **Method:** four read-only research agents, one per domain (A to D). Each ran the real CLI in scratch folders to reproduce its findings. No source file was changed.
- **Lead verification:** the lead re-ran the four highest-priority claims (D1, D2, A1, D3) in a separate scratch folder, and each one reproduced.

---

## 1. Executive summary

| Domain | Agent | Score | Main issue |
|---|---|---|---|
| A. CLI UX, ergonomics, POSIX | A | **8 / 10** | `init` can leave a half-written project that it then refuses to finish. `init` has no JSON mode. |
| B. Architecture (FCIS) | B | **8 / 10** | `compile` reports `files: []` after a partial write. Three decisions or I/O calls sit outside the pure core. |
| C. Startup, I/O, resources | C | **7.5 / 10** | Multi-domain `verify` parses `lib` and `@types` again for each domain. A concurrent `compile` deletes another run's temp file. |
| D. Validation, cross-platform, tests | D | **7 / 10** | `--out ''` deletes user files. A `*/` in a description injects code into the generated file. There is no Windows CI. |
| **Overall** | | **7.6 / 10** | |

**What is already strong:**
- The functional core is separate from the imperative shell. There is no `process.exit` in `src`, and every byte of output goes through an injected `CliIo`.
- Exit codes are 0/1/2/3 on every normal path.
- With `--format json`, stdout is exactly one object, and that object is checked against its schema.
- Flag parsing is strict: a flag from another command is named, typos get a suggestion, and a repeated flag is refused.
- `--help` and `--version` are fast, and a test guards that.
- Generated files are written atomically.
- EPIPE and a full stdout are handled.
- git is called without a shell, so `--base` cannot inject options.
- YAML parsing is defensive.
- CI runs a determinism job with a Turkish locale and a UTC+12:45 time zone.

The codebase is deliberate, and most findings are edge cases rather than design flaws.

**Main issues, by theme:**
1. **Data safety on failure paths.**
   - `--out ''` deletes `*.generated.ts` files in the working directory.
   - `init` writes files non-atomically, and that includes the user's `package.json`.
   - Temp-file cleanup deletes the temp file of a `compile` still running in another process.
   - After a partial write, the JSON report claims that no file was written.
2. **Trust boundary of the generated code.** Manifest descriptions go into the JSDoc without escaping, so `*/` can inject code into the generated file.
3. **Errors in the user's input are reported as urn-forge's own failure, and the reverse.**
   - A YAML alias bomb gives `internal-error` with exit 3.
   - A broken install gives exit 1 with a raw stack trace, and nothing on stdout in JSON mode.
4. **Gaps in the JSON contract.**
   - `init` has no `--format json`.
   - A usage error that comes before the command is known prints nothing to stdout.
   - A problem in a broken manifest has no `domain` key.
5. **Avoidable work.**
   - Each domain parses `lib` and `@types` again: a 4-domain `verify` could drop from about 2.6 s to about 1.2 s.
   - `compile` loads all of TypeScript only to strip types (about 200 ms).
   - tsx turns on source maps for the whole process, which slows the loading of TypeScript.
6. **Cross-platform.**
   - There is no `.gitattributes`, so a checkout with CRLF line endings fails gate 4.
   - There is no Windows CI, and the tooling scripts assume POSIX.
   - Gate 2 compares paths in two different forms, so it counts files twice when the project is reached through a symlink.

---

## 2. Prioritized action backlog

The backlog has atomic tasks, each sized for one PR of under 250 lines including tests. **IDs** point to the detailed findings in section 3. **Risk** is the impact on backwards compatibility and stability. **Depends** means the task should land after the listed task, because both touch the same code.

### P0: data safety, correctness of generated code, and the exit-code contract

| # | Task | IDs | Files | Lines | Risk | Depends |
|---|---|---|---|---|---|---|
| 1 | Refuse an empty value for any flag or positional argument (exit 2). In `project.ts`, use `!== undefined` instead of a truthiness test. Add golden cases for `--out ''`, `--base ''` and `diff ''`. | D1 | `options.ts`, `project.ts`, tests | ~40 | Low | |
| 2 | Escape manifest text in generated comments: add a `docText()` helper for the 4 JSDoc sites, and sanitise the source path in `header()`. Add a test that `transpileModule` reports no diagnostics. | D2 | `generate/code.ts`, `generated.test.ts` | ~30 | Low | |
| 3 | Extract a shared `writeAtomic(fs, path, text)` helper into `write.ts`, which removes its temp file when the write fails. Use it for the `package.json` update in `init` and for the gate-1 cache. | C6, B7 | `write.ts`, `init.ts`, `verify/completeness.ts` | ~60 | Low | |
| 4 | Make `init` all-or-nothing. The pre-check uses `stat`, so a folder at a file path counts as present. It checks every ancestor folder before writing anything. If a write still fails, it removes the files it wrote. Correct the `init` help ("1 a problem, nothing written", and add exit 3). | A1, A4(3) | `init.ts`, `usage.ts`, `init-plan.test.ts`, `init.txt` | ~110 | Low | 3 |
| 5 | Remove only temp files whose process is gone, and make temp names unique within one process. Sweep leftover `*.tsbuildinfo.<pid>.tmp` files too. | C4 | `write.ts`, `verify/completeness.ts` | ~60 | Low | 3 |
| 6 | Have `compile` keep the list of files already written when a later write fails: the writer reports each line through a callback, and `compileCommand` catches the system error. | B1 | `write.ts`, `commands/compile.ts`, `cli.ts`, `report.ts` | ~60 | Low | 5 |
| 7 | Catch the error from `document.toJS()` and report it as `manifest-shape` with exit 1, so an alias bomb is no longer `internal-error` with exit 3 (in compile, diff and gate 5). | D3 | `manifest.ts`, `hardening.test.ts` | ~30 | Low | |
| 8 | Guard the loading of modules in `bin` and `entry.ts`. A failed import gives exit 3, and in JSON mode the hand-built `internal-error` object. | A2 | `bin/urn-forge.js`, `entry.ts` | ~40 | Low | |

### P1: correctness and UX contract

| # | Task | IDs | Files | Lines | Risk | Depends |
|---|---|---|---|---|---|---|
| 9 | Gate 2 puts both sides in the same form before comparing paths (`realpathSync.native` or `samePath`). Add a bin test through a symlinked config. | D5 | `verify/boundary.ts`, `bin.test.ts` | ~40 | Low–Med | |
| 10 | Give the git calls a 60 s `timeout` plus `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never`, and say "timed out" when it fires. | C5a | `git.ts` | ~15 | Low | |
| 11 | Make the `--format` pre-scan skip the value of the flag before it. Say "`--format` needs a value" when `--format` comes last. | D7, A5(4) | `cli.ts`, `usage.txt` | ~30 | Low | |
| 12 | Clearer usage messages: `-v` suggests `--version`; `--help=x` says it takes no value; `help` becomes a suggestion candidate; lists read "compile, verify and diff". | A5 | `usage.ts`, `options.ts`, `cli.test.ts` | ~40 | Low | 11 |
| 13 | A usage error found before dispatch also writes a JSON `usage` problem to stdout when the arguments contain `--format json`. | A6 | `usage.ts`, `entry.ts` | ~30 | Low | 11 |
| 14 | Correct the help and docs: `diff --report` still exits 1 on a manifest that cannot be read or compiled, and `--features <path>` also accepts one `.feature` file. | A4(1,2) | `docs/reference/cli.md`, `usage.ts`, `AGENTS.md` | ~20 | Low | |
| 15 | Problems of a broken manifest carry `domain` whenever its `manifest:` header is valid. | A8 | `project.ts`, `compile.ts` | ~25 | Low | |
| 16 | `diff` accepts `-` for stdin (on one side only). The verdict line tells "cannot be read" apart from "does not compile". | A9 | `commands/diff.ts`, docs | ~25 | Low | |
| 17 | Add a closing `compile passed/failed: …` line to the text output of `compile`. This changes the golden files. | A7 | `commands/compile.ts`, goldens | ~20 | Med | 6 |
| 18 | Add `init --format json` with an `init_report` definition and the codes `init-conflict` and `package-json-invalid`. | A3 | `commands/init.ts`, `options.ts`, `cli.ts`, `codes.ts`, `self/domain.manifest.yaml`, docs | ~180 | Med | 4 |

### P2: performance

| # | Task | IDs | Files | Lines | Risk | Depends |
|---|---|---|---|---|---|---|
| 19 | Turn source maps off while `typescript` is `require`d (about 30–50 ms per run). | C3 | `ts.ts` | ~10 | Low | |
| 20 | Share one `SourceFile` cache across the domains of a `verify` run: a 4-domain run goes from about 2.4 s to about 1.1 s. | C1 | `verify/completeness.ts`, `commands/verify.ts`, `cache.test.ts` | ~80 | Low–Med | |
| 21 | Keep a content-addressed cache of the transpiled checks module in `node_modules/.cache/urn-forge`: a warm `compile` goes from about 300 ms to about 100 ms. | C2 | `compile.ts`, `project.ts` | ~100 | Low | 3 |
| 22 | Move `NAME` and `NAMESPACE` into a `src/names.ts` that imports nothing, so `init` no longer loads `yaml`. Optional: answer `--version` before tsx loads. | C7 | `init.ts`, `manifest.ts`, `bin/urn-forge.js` | ~35 | Low | 8 |
| 23 | Read the base-ref files with one `git cat-file --batch` instead of one `git show` per feature file. | C5b | `git.ts`, `verify/base.ts`, `base.test.ts` | ~70 | Med | 10 |

### P3: architecture and hygiene

| # | Task | IDs | Files | Lines | Risk | Depends |
|---|---|---|---|---|---|---|
| 24 | Delete the dead imports and locals, move `VERSION` into a leaf `version.ts`, and turn on `noUnusedLocals`. | B4 | `compile.ts`, `verify/completeness.ts`, `verify/gherkin.ts`, `usage.ts`, `tsconfig.json` | ~25 | Low | |
| 25 | Delete the ignored `_pass` wrappers in gates 1 and 2. | B6 | `verify/completeness.ts`, `verify/boundary.ts` | ~12 | Low | |
| 26 | Make `driftGate` pure: it takes the files on disk as a map, and the command reads them. | B3 | `verify/drift.ts`, `commands/verify.ts` | ~40 | Low | |
| 27 | Pass gate 2's counts as data instead of rewriting its summary with a regex. | B5 | `verify/summary.ts`, `verify/boundary.ts`, `verify/types.ts` | ~40 | Low | 9 |
| 28 | Add a pure `summarizeDiff`, and have the `diff` command only gather and print. | B2 | `diff/summary.ts`, `commands/diff.ts`, `diff.test.ts` | ~90 | Low | 16 |
| 29 | Move the features-path checks and the choice of cache folder into `verify/inputs.ts`, as a pure part plus a shell part. | B7(1) | `commands/verify.ts`, `verify/inputs.ts` | ~65 | Low | |

### P4: cross-platform and test coverage

| # | Task | IDs | Files | Lines | Risk | Depends |
|---|---|---|---|---|---|---|
| 30 | Add a root `.gitattributes` (`eol=lf`, generated files `eol=lf`), have `init` write one, and give the drift gate a hint about CRLF line endings. | D4 | `.gitattributes`, `templates/starter`, `verify/drift.ts`, `init.txt` | ~60 | Low | 26 |
| 31 | Windows tooling: use `shell` on win32 in `check.mjs` and `test-tarball.mjs`; use `fileURLToPath` in `internal-error.test.ts`; skip the `sh` and symlink tests on win32; add a `windows-latest` row to the CI matrix. | D6 | `scripts/check.mjs`, `scripts/test-tarball.mjs`, tests, `ci.yml` | ~50 | Low | 30 |
| 32 | Read env through `CliIo.env` and treat `URN_FORGE_DEBUG=0` as off; add `.bin-*` to `.gitignore`; add end-to-end cases for `tsconfig-unreadable`, an invalid `init` name, `--base` outside git, and CRLF, BOM and alias manifests. | D8 | `cli.ts`, `.gitignore`, `golden/`, `bin.test.ts` | ~120 | Low | 1, 7 |

### Sequencing notes
- **`write.ts`:** tasks 3, 5 and 6 all change it; land them in that order. Task 3's `writeAtomic` is also what task 21's cache write reuses.
- **`cli.ts` (`formatOf`):** tasks 11, 12 and 13 all change it; land them in that order.
- **`verify/drift.ts`:** tasks 26 and 30 both change it.
- **Golden files:** tasks 4, 11, 17, 18 and 30 change them. Review the golden diffs on their own.
- **Not recommended:**
  - Streaming the input files: the largest input is 73 KB, and the parsers need the whole text (C).
  - SIGINT or SIGTERM handlers: the atomic renames already cover an interrupted run (C).
  - A `--quiet` flag, or renaming `diff --report`: the exit codes and `--format json` already serve scripts, and a rename would break callers (A).
- **Observation for the starter template:** add `"types": ["node"]` to the starter `tsconfig.json`. Without it, TypeScript includes every `@types` package, which costs about 330 ms of a starter `verify`. This is optional, and it is a decision for the maintainers.

---

## 3. Detailed findings by agent

Each subsection below is that agent's full report. The `scratchpad/...` paths it names were temporary folders of the audit session and are not kept; the evidence is quoted inline. It covers, for each finding: evidence (file and line, plus a code excerpt or a reproduced command), the proposed fix, risk, and PR size. Each report also lists what the agent checked and found sound.

### Agent A: CLI UX, ergonomics and POSIX/standard compliance for `urn-forge`

Scope: command hierarchy, flags, help vs docs vs behavior, exit codes, stdout/stderr routing, JSON mode, TTY/colors.
Method: read `bin/urn-forge.js`, `src/{entry,cli,options,usage,report,diagnostics,project,init}.ts`, `src/commands/*.ts`, `docs/reference/cli.md`, `AGENTS.md`, and the goldens. Then ran the real CLI in `scratchpad/agentA` (`init`, then `compile`, `verify` and `diff`, with `node_modules/urn-forge` symlinked to the package, as `tests/starter.test.ts` does) and in two throwaway dirs (`agentA2`, `fake`). No repo file was modified.

#### Domain health score: 8 / 10

The CLI is deliberate and mostly correct. It runs on strict `node:util.parseArgs`. Each command takes only its own options, and a flag from another command gets its own message ("--base is not an option of compile; it is an option of verify"). Misspelled long flags get a Levenshtein suggestion. A repeated flag is rejected, `--` ends option parsing and `--flag=value` works. Exit codes 0/1/2/3 are kept on every normal path. In JSON mode, stdout carries exactly one object, which is checked against urn-forge's own schema, including usage errors after dispatch. Nothing goes to stdout in JSON mode except that object. EPIPE and full-disk cases are handled in the bin. There is no ANSI output and no interactive prompt, so TTY detection and NO_COLOR are not needed.

The points lost are real but narrow:
- `init` is not atomic on I/O failure, and it can leave a project that `init` then refuses to finish.
- A broken install escapes the exit-3 and JSON contract.
- `init` has no machine-readable mode.
- The help and docs contain a few small inaccuracies.
- Several messages around help, version and `--format` are misleading.

#### What is already done well (verified)

| Area | Evidence |
| --- | --- |
| Strict per-command flags, with a "belongs to another command" hint | `compile --base main --format json` gives exit 2 and `{"ok":false,"files":[],"problems":[{"code":"usage",...,"message":"--base is not an option of compile; it is an option of verify",...}]}` |
| Typo suggestions | `compile --mainfest x` gives exit 2 and `unknown option --mainfest; did you mean --manifest?` on stderr |
| `--flag=value`, `--`, repeated flags | `compile --format=json` works. `diff -- -old.yaml new.yaml` gives exit 0. `compile -- --format json` gives exit 2 and "takes no argument: --format json". `--format json --format text` gives exit 2 and "--format is given two times" |
| A missing value is caught, not silently swallowed | `compile --manifest --format json` gives exit 2 and `--manifest needs a value` (it does not treat `--format` as the manifest path) |
| JSON usage errors after dispatch | Unknown option, foreign option, a wrong positional count for `diff`, a duplicate flag: all give one JSON object on stdout, exit 2 and empty stderr |
| JSON purity | `verify --format json` on a passing and a failing project, `compile --format json` and `diff --format json`: stdout is one JSON line and stderr is empty. `Report.out` is a no-op in JSON mode (`src/report.ts:59-61`) |
| A stable JSON shape | `EMPTY_REPORT` (`src/report.ts:34-38`) gives every key on every path, and `brokenBy` self-checks before writing (`src/report.ts:93-98`) |
| Exit codes | 0 pass or warnings, 1 failure (`config-unreadable`, `manifest-unreadable`, `yaml-syntax`, `io-error`, gate failure, base ref unreadable), 2 usage, 3 internal (in the try block, `src/cli.ts:46-68`). A full disk gives exit 1 and one stderr line (`compile --format json > /dev/full`). `verify \| head -1` exits 0 with no EPIPE noise |
| Help | `-h`, `--help`, `help <cmd>` and `<cmd> --help` all go to stdout with exit 0. No command prints the usage to stderr with exit 2. `--version`, `-V` and `version` give exit 0, and an extra argument gives exit 2 |
| stdout/stderr policy | Documented (`docs/reference/cli.md:32`) and implemented consistently: the report goes to stdout, and only usage, internal errors and write failures go to stderr. This is a defensible choice for a linter-like tool |
| Fast paths | `--help` and `--version` load only `usage.ts` (`src/entry.ts`) |
| Colors and TTY | No ANSI escapes are emitted anywhere (grep for `isTTY`, `NO_COLOR` and escape codes: none), and no prompts. Safe for CI and agents |

#### Findings

##### A1. `init` is not atomic: an I/O failure leaves a half-written project that `init` then refuses to finish
- **Where:** `packages/urn-forge/src/init.ts:80-96` (`exists` uses `readFile`, and the write loop at :92-95), `src/usage.ts:19` and `:25` (help text).
- **Anti-pattern:** The preflight only checks that each target *file* is absent. It does not check that each parent folder can be created. If `features` is a regular file, the loop has already written 4 files when `mkdir features/` fails. The help promises "It writes no file when …" and "1 nothing written". Re-running `init` is then refused because of the files that `init` itself wrote.
  ```
  $ echo x > features && urn-forge init
  features  error  io-error  mkdir failed: EEXIST
    fix: Correct the path or the permissions that the message names, and run the command again.
  exit=1
  $ ls -a  ->  .claude  AGENTS.md  cucumber.json  domain.manifest.yaml  features
  $ rm features && urn-forge init
  init writes no file: these exist already: cucumber.json, domain.manifest.yaml
  exit=1
  ```
  `exists = readFile(...)` also reports a *directory* at a file path (for example a folder named `src/core.ts`) as absent. That gives the same partial write, this time with EISDIR.
- **Remediation:**
  1. Do all the checks in `planInit` and `initProject` before any write. Use `stat` in place of `readFile`: an existing non-file at a template path counts as present ("… exists and is a folder"). For each write, walk `dirname()` up to `cwd`: any ancestor that exists and is not a directory makes the plan `{ ok: false, message: 'init writes no file: features is a file, not a folder' }`.
  2. As a safety net, record the paths written so far. On a throw, `rm` the files that were written (only those not in `present`), then rethrow, so that "nothing written" stays true for `io-error` too.
- **Risk:** Low. This only changes failure paths, and the happy path is byte-identical.
- **PR size:** about 60 lines of source and 40 lines of test (`init-plan.test.ts`).

##### A2. A broken install escapes the exit-code and JSON contract (exit 1, raw stack, empty stdout under `--format json`)
- **Where:** `packages/urn-forge/src/entry.ts:11` (`await import('./cli.js')` is outside any try) and `packages/urn-forge/bin/urn-forge.js:19-21` (`register()` and the top-level import are unguarded).
- **Anti-pattern:** The docs say "Exit 3 is a bug of urn-forge … With `--format json`, each exit code comes with the one JSON object, also exit 3". A missing or corrupt dependency, or a tsx registration failure, instead crashes in module loading. Reproduced with a copy of the package whose `node_modules` lacks `yaml`:
  ```
  $ urn-forge --version         -> 0.2.7, exit 0     (fast path works)
  $ urn-forge compile --format json
  Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'yaml' imported from …/src/report.ts
      at Object.getPackageJSONURL (node:internal/…)
  exit=1, stdout empty
  ```
  Exit 1 means "your project failed", so an agent that follows AGENTS.md ("exit 3: report it, and do not change the project") will start editing the project instead.
- **Remediation:** Guard both levels:
  ```ts
  // bin/urn-forge.js
  try {
    register();
    const { run } = await import('../src/entry.ts');
    process.exitCode = await run(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`urn-forge: internal-error: cannot load urn-forge: ${error?.message ?? error}\n`);
    if (process.env.URN_FORGE_DEBUG && error?.stack) process.stderr.write(`${error.stack}\n`);
    process.exitCode = 3;
  }
  ```
  In `entry.ts`, wrap `import('./cli.js')` the same way. When the argv asks for `--format json` (reuse a dependency-free `formatOf`, moved to `usage.ts`), also write `{"ok":false,"problems":[{"code":"internal-error","severity":"error","message":…,"fix":<CODES['internal-error'].fix>}]}` to stdout. Build the object by hand, because the `Report` and `self` modules are what failed to load.
- **Risk:** Low. This only affects paths that currently crash.
- **PR size:** about 40 lines and a test that injects a failing import.

##### A3. `init` has no machine-readable mode, and its failures carry no code or fix
- **Where:** `packages/urn-forge/src/commands/init.ts:13-16` (`io.stdout(result.message); return 1;`), `src/options.ts:11` (`init` has no `format`), `src/codes.ts:15` ("init gives a wrong command line as text, with no code").
- **Anti-pattern:** Every other command speaks `{ ok, problems:[{code, fix}] }`. `init`, which is the first command an agent runs, gives only prose on stdout:
  ```
  $ urn-forge init --format json
  urn-forge init: --format is not an option of init; it is an option of compile and verify and diff   (stderr, exit 2)
  $ urn-forge init       (second run)
  init writes no file: these exist already: cucumber.json, …   (stdout, exit 1, no code, no fix line)
  ```
  So an agent cannot tell "already initialised" apart from "package.json is not JSON" without parsing the message.
- **Remediation:**
  - Add `format: STRING` to `COMMAND_OPTIONS.init`, and include `init` in the `formatOf` and `Report` command set in `cli.ts:28-29`.
  - Add an `init_report` definition (`{ ok, files: [{ status: wrote|kept|updated, path }], problems }`) to `self/domain.manifest.yaml`.
  - Add two codes to `CODES`: `init-conflict` ("a starter file exists already", fix: "Run init in an empty folder, or remove the files that the message lists") and `package-json-invalid`.
  - Route `initCommand` through `report.problem` and `report.end`. Text output stays the same apart from the `fix:` line that other commands already print.
  - Update the codes tables in AGENTS.md and cli.md (the tests keep them in sync).
- **Risk:** Medium. This is an additive flag, but the text failure output of `init` gains a `code` and `fix` line, so `tests/golden/init.txt` changes and anyone matching the exact message would see a different line.
- **PR size:** about 180 lines across source, self manifest, docs tables and goldens.

##### A4. The help text and docs disagree with behavior in three places
- **Where and evidence:**
  1. `docs/reference/cli.md:81`: "`--report` lists the changes and always exits with `0`." This is false when a manifest does not compile or cannot be read (`src/commands/diff.ts:30-32` runs before `--report` is consulted):
     ```
     $ urn-forge diff --report bad.yaml domain.manifest.yaml   -> yaml-syntax …, "diff failed: a manifest does not compile", exit=1
     ```
     The code is right and the doc is wrong.
  2. `src/usage.ts:37,47,70` (verify help and usage): `--features <dir>` "The directory of the .feature files". A single `.feature` file is accepted (`src/commands/verify.ts:122`, and the AGENTS.md `missing-input` row mentions it):
     ```
     $ urn-forge verify --features one.feature  -> verify passed (gates 1, 2, 3, 4), exit 0
     ```
  3. `src/usage.ts:25` (init help): "Exit codes: 0 written, 1 nothing written …, 2 wrong command line". It omits exit 3, which `init` can return through `cli.ts:46-68`, and "1 nothing written" is false for `io-error` (see A1).
- **Remediation:**
  - In cli.md, change the text to "`--report` lists the changes and exits with `0` on a breaking change; a manifest that cannot be read or does not compile still exits `1`." Mirror this in the `diff` help line ("and do not fail on a breaking change" is already accurate).
  - Change `--features <dir>` to `--features <path>`, described as "A .feature file, or a directory of them (default: features)", in `HELP.verify`, `USAGE`, cli.md:11 and AGENTS.md:188.
  - Change the init help to "Exit codes: 0 written, 1 a problem (nothing written), 2 wrong command line, 3 urn-forge itself failed (report it)".
- **Risk:** Low. Text only, although the `usage.txt` and `init.txt` goldens and the docs-sync tests need updating.
- **PR size:** about 15 to 25 lines.

##### A5. Messages around help, version and `--format` mislead or fall short of the parser's own standard
- **Where:** `src/usage.ts:134`, `src/options.ts:47-53` and `:63`, `src/cli.ts:13-20` and `:32`, `src/options.ts:51`.
- **Evidence:**
  ```
  $ urn-forge -v                 -> "urn-forge: put -v after the command"  (exit 2). -v is not an option of any command; the user meant -V/--version
  $ urn-forge compile --help=1   -> "unknown option --help"                (exit 2). --help is valid; it takes no value
  $ urn-forge compile --hlep     -> "unknown option --hlep"                (no suggestion: help is not among the candidates of nearest())
  $ urn-forge compile --format   -> '--format must be text or json, not ""' while `--manifest` gives "--manifest needs a value"
  $ urn-forge init --format json -> "… it is an option of compile and verify and diff"  (list grammar)
  ```
- **Remediation:**
  - `usage.ts:134`: when `command` is `-v` or `--v*`, say `unknown option ${command}; did you mean --version (-V)?`. Only say "put X after the command" when X is an option of some command (check `COMMAND_OPTIONS`; this needs the options table to move into a small dependency-free module, or a duplicated name list).
  - `options.ts`: pass `[...Object.keys(COMMAND_OPTIONS[command]), 'help']` to `nearest()`. Map `--help=…` and `-h=…` to "--help takes no value".
  - `cli.ts:16`: when `--format` is the last argument, or is followed by `--` or `-…`, return a sentinel and throw `UsageError('--format needs a value')`.
  - `options.ts:51`: join the list with a helper, giving "compile, verify and diff".
- **Risk:** Low. Only message text changes. Exit codes and JSON shape are unchanged.
- **PR size:** about 40 lines, plus a few `cli.test.ts` assertions.

##### A6. JSON mode is ignored on the paths before dispatch, so a JSON consumer reads an empty stdout
- **Where:** `src/usage.ts:98-136` (`answerWithoutCommand` always writes text to stderr), `src/entry.ts:9`.
- **Evidence:**
  ```
  $ urn-forge verfy --format json        -> stdout empty, stderr "urn-forge: unknown command verfy", exit 2
  $ urn-forge --format json compile      -> stdout empty, stderr "urn-forge: put --format after the command", exit 2
  ```
  A wrapper doing `JSON.parse(stdout)` throws on `''`. In this one class of error, the documented "a wrong command line is a problem with the code `usage`" (cli.md:52) does not hold.
- **Remediation:** In `answerWithoutCommand`, when the error branch is taken and the argv anywhere before `--` contains `--format json` or `--format=json`, also write `{"ok":false,"problems":[{"code":"usage","severity":"error","message":…,"fix":…}]}` to stdout. There are no command keys, because no command is known. Keep the stderr text as it is. Help output with `--format json` (`compile --help --format json` prints text with exit 0) can stay as it is, but document it: help is always text.
- **Risk:** Low. This is additive stdout on an exit-2 path. The schema needs a command-less report shape (`problems` and `ok` only), or the `usage` fix can be inlined from `CODES`.
- **PR size:** about 30 lines.

##### A7. `compile` text output has no verdict line, unlike `verify` and `diff`
- **Where:** `src/commands/compile.ts:11-13` and `:23`, and the goldens in `tests/golden/compile.txt`.
- **Evidence:** `verify` ends with `verify passed …` or `verify failed: …`, and `diff` with `diff passed/failed: …`. `compile` ends with whatever line came last:
  ```
  $ urn-forge compile --manifest bad.yaml
  bad.yaml:2  error  yaml-syntax  …
    fix: Correct the YAML at the line that the problem gives.
  exit=1                       (no "compile failed" line)
  ```
  The golden shows a successful compile whose last-but-one line is a `warning`. cli.md:32 says the report holds "its result lines, its problems with their fixes, and its verdict". Humans and log scrapers cannot tell the outcome from the tail of the log.
- **Remediation:** Before `report.end`, add `report.out('compile failed: the config is not valid' | 'compile failed: the manifest does not compile' | 'the manifest cannot be read')`, and on success `report.out(\`compile passed: ${wrote} written, ${unchanged} unchanged, ${removed} removed\`)`. Reuse the phrasing that `verify.ts:131,136` already uses. This is text only, so the JSON stays unchanged.
- **Risk:** Medium for anyone diffing exact text output, because it adds a line. Low for stability.
- **PR size:** about 20 lines of source and the golden updates.

##### A8. JSON problems lose `domain` exactly when the manifest has an error
- **Where:** `src/project.ts:74` (the URN is passed only when `compiled.model` exists).
- **Evidence (from `tests/golden/compile.txt`):** the same `deprecated-use` warning carries `"domain":"urn:demo:booking"` when compile passes, but has no `domain` when another error in the same manifest fails the compile. In a multi-domain config, an agent filtering `problems` by `domain` misses every error of a broken domain, which is the case where it matters most.
- **Remediation:** Derive the URN from the header whenever the `manifest:` header (namespace and domain) is valid, even when the rest fails. Either expose `header` from `compileManifest` independently of `model`, or read `namespace` and `domain` from the parsed YAML after validating them with `urn.ts`. Pass that to `showDiagnostics`.
- **Risk:** Low. This adds an optional key that is already in the schema.
- **PR size:** about 25 lines.

##### A9. `diff` does not accept `-` for stdin, and calls an unreadable manifest one that "does not compile"
- **Where:** `src/commands/diff.ts:17-31`.
- **Evidence:**
  ```
  $ urn-forge diff - domain.manifest.yaml < domain.manifest.yaml
  -  error  manifest-unreadable  the manifest does not exist
  diff failed: a manifest does not compile        exit=1
  ```
  `-` for stdin is the POSIX and utility convention. It is the natural way to compare against git without a temp file: `git show main:domain.manifest.yaml | urn-forge diff - domain.manifest.yaml`. Separately, the verdict line says "does not compile" for a file that was never read. `verify` already distinguishes the two cases (`verify.ts:136`).
- **Remediation:** When `path === '-'` (at most one side), read the text with `readFileSync(0, 'utf8')` and display it as `<stdin>`. Choose the verdict line from the codes in `report.problems`: `manifest-unreadable` gives "a manifest cannot be read", and anything else gives "a manifest does not compile". Document `-` in `HELP.diff` and cli.md.
- **Risk:** Low. This is additive, and only the failure text changes.
- **PR size:** about 25 lines and a test.

#### Considered and not filed (deliberate or acceptable)
- **Problems on stdout in text mode.** This is documented (cli.md:32), matches tsc and eslint, and keeps `verify > report.txt` complete.
- **Rejecting repeated flags instead of last-wins.** This is documented, and it is safer for agents.
- **No short aliases for command options.** The surface is small, and long flags are clearer for agents.
- **No `--quiet`.** Exit codes plus `--format json` cover scripting. Optional.
- **`diff --report` naming.** It means "do not fail", which is unusual (`--no-fail` or `--exit-zero` elsewhere). Renaming would break callers, so leave it.
- **`compile --help --format json` printing text help.** This is conventional, and only needs a doc note (see A6).
- **`cli.ts:42-43` `default: return 2`.** This is unreachable (`answerWithoutCommand` handles unknown commands) and harmless.
- **`compile --out package.json` gives `mkdir failed: EEXIST`.** The message could be clearer, but this is validation (Agent C's domain).

---

### Agent B: Architectural integrity and Functional Core / Imperative Shell

Scope: `packages/urn-forge/src`. This was a read-only audit. I grepped every `process.*`, `console.*`, `Date`, `node:fs`, `node:child_process`, `node:crypto`, dynamic `import()` and `new Function` call in src and assigned each one to a layer. I read every command, every shell adapter and every verify gate. I ran `tsc --noUnusedLocals` and reproduced B1 against a scratch project.

#### Layer map

**Pure core (reads no file, prints nothing, no ambient state)**
- `manifest.ts`, `model.ts`, `diagnostics.ts`, `codes.ts`, `urn.ts`
- `cel/parse.ts`, `cel/check.ts`, `cel/print.ts`, `cel/functions.ts`, `cel/time.ts`
- `rules.ts`, except the asset read (see "Accepted trade-offs")
- `compile.ts`: deterministic. It uses `createHash` and `ts.transpileModule` + `new Function` in memory.
- `generate/code.ts`, `generate/emit-cel.ts`, `generate/plan.ts`. `generate/runtime.ts` is copied into the output; its `new Date(...)`/`Intl` calls are deterministic conversions on given ms, not clock reads.
- `diff/classify.ts`, `diff/versions.ts`
- `verify/gherkin.ts`, `verify/contract.ts`, `verify/summary.ts`, `verify/types.ts`, `verify/gate-rules.ts`
- `verify/base.ts`: pure over the injected `TreeReader` port
- `project-paths.ts`: pure; `same`/`show` are injected
- `config.ts#configProblems`, `init.ts#planInit`, `options.ts`, `self.ts` and the `self/` harness

**Presentation (pure apart from the `CliIo` port)**
- `report.ts`: `Report`, `display`, `lineOf`, `fixFor`. It writes only through the injected `CliIo`.
- `usage.ts`: pure, except one `readFileSync(package.json)` at module load for `VERSION`

**Imperative shell / adapters**
- `entry.ts`, `cli.ts`: the only places with `process.cwd()`, `console.*` and `process.env`
- `commands/compile.ts`, `commands/verify.ts`, `commands/diff.ts`, `commands/init.ts`
- `project.ts`: reads config and manifest; `samePath` uses `realpathSync` and `process.platform`
- `write.ts`: has a `WriterFiles` port. `git.ts`: the only `child_process` caller, behind `TreeReader`.
- `files.ts`, `assets.ts`, `ts.ts` (lazy require), `config.ts#loadConfig` (dynamic import), `init.ts#initProject`
- `verify/completeness.ts`: TS program plus a cache write. `verify/boundary.ts`: `existsSync`/`realpathSync` plus the TS program.
- `verify/drift.ts`: reads the FS (see B3)

No core module imports a shell module at runtime, apart from the two type/constant leaks in B4 and `verify/drift.ts -> write.ts` (B3).

#### What is already done well

- **FC/IS is real, not aspirational.** `process.exit` and `process.exitCode` appear nowhere in src. `console.*`, `process.cwd()` and `process.env` appear only in `entry.ts` and `cli.ts`. `main()` returns an exit code, and the whole CLI runs through an injected `CliIo { cwd, stdout, stderr }`. The golden tests rely on this.
- **No clock, locale or env reads in `generate/`**, as the architecture page requires. Fingerprints are content hashes.
- **Decisions are pure and live outside the commands.** Examples: `resolveProject` (`project-paths.ts:39`), `planGenerated` (`generate/plan.ts:15`), shared by the writer and gate 4, `planInit` (`init.ts`), `summarizeVerify` (`verify/summary.ts:25`) and `baseContract` over a `TreeReader` (`verify/base.ts:23`). Each has its own unit tests (`project-paths.test.ts`, `plan.test.ts`, `init-plan.test.ts`, `summary.test.ts`, `base.test.ts`).
- **Ports where they matter.** `git.ts` is the only process spawner, behind `TreeReader`. `write.ts` exposes `WriterFiles` for tests and writes atomically (temp file plus rename).
- **Command entrypoints are thin**: init 21 lines, compile 24, diff 54, verify 88. `cli.ts` (77 lines) does only dispatch and error-to-exit-code mapping. Command modules are lazy-loaded.
- **Self-hosting.** Domain decisions (`judge_gate`, `judge_version_change`, `fix_of`, `find_uncovered_rules`) run through urn-forge's own generated harness (`self.ts#decide`), so the core's answers are contract-checked at runtime.
- **Error taxonomy is mostly consistent.** Compile problems are values (`Diagnostics`). Config loading returns a result type. Usage errors throw `UsageError`, and `cli.ts` maps it to exit 2. System errors map to `io-error` with exit 1. Contract bugs map to `internal-contract` with exit 3.

#### Findings

##### B1: `compile` loses its record of files already written when a later write fails (JSON report says `files: []`)

- **Where**: `src/commands/compile.ts:10-22`, `src/write.ts:52-73`, `src/cli.ts:50-53`
- **Anti-pattern**: the writer reports results only by its return value and signals failure by throwing. When a write in domain N (or file N) throws, the lines collected so far are dropped. `cli.ts` then catches the error and calls `report.end(1)` with no `extra`, so `EMPTY_REPORT.compile` supplies `files: []`. In text mode the earlier lines were already printed, so the text and JSON reports disagree about what changed on disk.
  ```ts
  // commands/compile.ts
  for (const result of results) {
    for (const line of await writeGenerated(result.domain.outDir, result.files)) { files.push(...) }  // throws mid-loop
  }
  return report.end(0, { files });
  // cli.ts
  if (isSystemError(error)) { report.problem({ code: 'io-error', ... }); return report.end(1); }  // files lost
  ```
  **Reproduced**: a config with two domains, where the second `out` is `blocker/gen` and `blocker` is a regular file. `--format json` printed `{"ok":false,"files":[],...,"io-error ... mkdir failed: ENOTDIR"}`, but `gen/domain.generated.ts` had been written. Text mode printed `unchanged gen/domain.generated.ts` before the error.
- **Remediation**: make the failure a value at the shell boundary.
  ```ts
  // write.ts
  export type WriteLine = { readonly status: 'wrote' | 'unchanged' | 'removed'; readonly path: string };
  export async function writeGenerated(dir, files, fs = NODE_FILES, onLine: (l: WriteLine) => void = () => {}): Promise<WriteLine[]>
  // call onLine(line) as each file completes, as well as pushing it.

  // commands/compile.ts
  const files: ReportFile[] = [];
  try {
    for (const result of results) await writeGenerated(result.domain.outDir, result.files, undefined, (line) => { files.push(...); report.out(...); });
  } catch (error) {
    if (!isSystemError(error)) throw error;       // move isSystemError from cli.ts to report.ts and export it
    report.problem({ code: 'io-error', ... });
    return report.end(1, { files });              // the partial list survives
  }
  ```
  Add a golden or CLI test that uses the two-domain blocker setup above.
- **Risk**: Low. The JSON shape is unchanged; `files` becomes accurate on the failure path. Exit code unchanged.
- **PR size**: ~60 lines (including the test).

##### B2: `diff` makes its pass/fail decision inside the command handler, with no pure `summarizeDiff`

- **Where**: `src/commands/diff.ts:33-53`
- **Anti-pattern**: `verify` gathers, decides with `summarizeVerify`, then renders. `diff` mixes all three in the handler: the breaking count, the summary text, the "allowed or `--report`" rule and the exit code are computed between `report.out` calls.
  ```ts
  const verdict = decide('judge_version_change', { from_version: from, to_version: to });
  const allowed = verdict.output === 'breaking_allowed';
  if (allowed || values.report) { report.out(`diff passed: ...`); return report.end(0, {...}); }
  report.out(`diff failed: ${summary}: ${why}`);
  return report.end(1, {...});
  ```
  This breaks the architecture page's rule ("a decision is a pure function in a module that reads no file and prints nothing"). The `--report` downgrade and the verdict text can only be tested end to end; `tests/diff.test.ts` tests `allowsBreaking`, not this composition.
- **Remediation**: add `src/diff/summary.ts`:
  ```ts
  export interface DiffSummary { passed: boolean; verdict: string; from: string; to: string; breaking: number; allowed: boolean; why: string }
  export function summarizeDiff(changes: readonly Change[], from: string, to: string, reportOnly: boolean, judge: (from: string, to: string) => { allowed: boolean; why: string }): DiffSummary
  ```
  The command becomes: read and compile both sides, `classify`, `summarizeDiff(..., (f, t) => { const v = decide('judge_version_change', ...); return { allowed: v.output === 'breaking_allowed', why: v.value.reason }; })`, render the lines, then `report.end(s.passed ? 0 : 1, ...)`. Add table tests in `tests/diff.test.ts`.
- **Risk**: Low. A pure refactor; the goldens pin the bytes.
- **PR size**: ~90 lines.

##### B3: Gate 4 (`driftGate`) does filesystem I/O inside `verify/`, and core `verify/` imports shell `write.ts`

- **Where**: `src/verify/drift.ts:4,22-24`
- **Anti-pattern**: the other content gates are pure over inputs the command gathers. Gate 3 takes `features` texts; gate 5 takes `baseContract(gitTree(...))`. The drift gate reads the folder itself, which makes it `async` and couples `verify/` to `write.ts`:
  ```ts
  import { readGenerated } from '../write.js';
  export async function driftGate(outDir, files, show): Promise<GateOutcome> {
    for (const entry of planGenerated(await readGenerated(outDir, files), files)) { ... }
  ```
- **Remediation**: make the gate a pure function over what is on disk.
  ```ts
  export function driftGate(outDir: string, existing: ReadonlyMap<string, string>, files: readonly GeneratedFile[], show: (p: string) => string): GateOutcome
  // commands/verify.ts
  driftGate(d.outDir, await readGenerated(d.outDir, result.files), result.files, show),
  ```
  Unit-test it with an in-memory `Map`, as `plan.test.ts` does.
- **Risk**: Low. `driftGate` is not exported from `index.ts`, so only internal call sites and tests change.
- **PR size**: ~40 lines.

##### B4: Dependency-direction leaks and dead imports in core modules

- **Where**:
  - `src/compile.ts:5,8,10`: `import { domainUrn }`, `import type { DomainConfig } from './config.js'` and `header` are all unused. `tsc --noUnusedLocals` reports TS6133 on each. The type import makes the core compiler reference the config module (shell: it does `await import()` of user code). The `domainUrn` value import is kept at runtime under `verbatimModuleSyntax`.
  - `src/verify/completeness.ts:12`: `import { VERSION } from '../usage.js'`. A gate depends on the CLI help/usage module. That module reads `package.json` at module load (`usage.ts:9`) and imports `config.ts`.
  - `src/verify/gherkin.ts:209`: `const errors = ...` is computed and never used (TS6133).
- **Anti-pattern**: core and gate modules point at presentation/shell modules for a constant or for nothing. Because `noUnusedLocals` is not enabled, this drift goes unnoticed.
- **Remediation**:
  1. Delete the three unused imports in `compile.ts` and the dead `errors` in `verify/gherkin.ts`.
  2. Move `VERSION` into a leaf `src/version.ts` that imports nothing, and re-export it from `usage.ts` and `cli.ts` for compatibility. Better: pass it in, e.g. `CoreOptions.cacheKey?: string` (or `toolVersion`) from `commands/verify.ts`, so the gate gets the value injected.
  3. Enable `"noUnusedLocals": true` in `packages/urn-forge/tsconfig.json`. Leave `noUnusedParameters` off; B6 covers the `_pass` parameters.
- **Risk**: Low. No public export changes (`VERSION` is still exported from `cli.ts`).
- **PR size**: ~25 lines.

##### B5: `summarizeVerify` parses gate 2's human-readable summary with a regex

- **Where**: `src/verify/summary.ts:47`, which depends on the exact string built at `src/verify/boundary.ts:114`
- **Anti-pattern**: string coupling between modules. The pure decision rewrites another module's display text by pattern-matching it:
  ```ts
  const summary = o.summary.replace(/: \d+ problem\(s\)$/, `: ${problems.length} problem(s); ${removed} shown under ...`);
  ```
  If `boundary.ts` changes its wording, the replace silently does nothing. That already happens on one path. Gate 2's early return for an unreadable tsconfig (`boundary.ts:49-51`) has the summary `'the tsconfig cannot be read'`. With several domains sharing one tsconfig, the duplicate `tsconfig-unreadable` problem is still removed from the later domains, but their summary does not say where it went.
- **Remediation**: carry structure, not prose. Either:
  - (a) add an optional `summaryOf?: (problemCount: number) => string` to `GateOutcome` (or a `counts` field) that gate 2 fills in, and have `summarizeVerify` call it; or
  - (b) keep `summary` as the prefix only (`"N core file(s), M shell file(s)"`) and have the renderer append `: K problem(s)` from `problems.length`.

  Option (a) keeps the goldens byte-identical. Add a `summary.test.ts` case for the tsconfig-unreadable dedupe path.
- **Risk**: Low. Internal type only; text bytes unchanged under (a).
- **PR size**: ~40 lines.

##### B6: Gates 1 and 2 compute a `pass` value that is then ignored (two sources of truth)

- **Where**: `src/verify/completeness.ts:137,162`, `src/verify/boundary.ts:48,114`
- **Anti-pattern**: vestigial parameters from before `gateOutcome` delegated the verdict to `decide('judge_gate', ...)`:
  ```ts
  const result = (_pass: boolean, summary: string, problems: GateProblem[]): GateOutcome => gateOutcome(1, summary, problems);
  return result(errors === 0, `tsc: ...`, problems);   // errors === 0 is discarded
  ```
  Readers can reasonably think the gate decides its own pass, while the self-harness actually decides it from problem severities. If the two ever disagree, the local expression silently loses.
- **Remediation**: delete the `result` wrappers and call `gateOutcome(1, summary, problems)` / `gateOutcome(2, summary, problems)` directly.
- **Risk**: Low. No behaviour change.
- **PR size**: ~12 lines.

##### B7: Filesystem access has no single port, and `verify`'s input gathering lives in the command

- **Where**: `src/commands/verify.ts:19-24` (the `features()` helper with `existsSync`/`statSync`), `:46-52` (cache-dir policy plus `readFileSync` of features), `src/init.ts:120-131` (`initProject` writes with raw `fs/promises`), `src/files.ts`, `src/project.ts:58`
- **Anti-pattern**: three FS styles coexist. Sync `node:fs` is used in `project.ts`, `commands/diff.ts`, `commands/verify.ts`, `files.ts` and `boundary.ts`. Async `fs/promises` is used in `write.ts` and `init.ts`. Only `write.ts` has an injectable port. As a result:
  - The validation rules for the features path (it does not exist; it is a file but not a `.feature`) and the cache-dir decision (`node_modules` exists, so use `.cache/urn-forge`) can only be tested through the CLI. They are decisions embedded in the command (`verify.ts:20-23,46-48`).
  - `initProject` writes the starter with non-atomic `writeFile` in a loop. A mid-loop failure leaves a partial starter, which undercuts `planInit`'s "writes all of its files or none" (that guarantee covers only pre-validation).
- **Remediation** (keep it incremental, no big port):
  1. Extract `src/verify/inputs.ts` with a pure `featuresProblems(path, stat: { exists: boolean; isDir: boolean }, show)` and a shell `gatherFeatures(path, show)`. `commands/verify.ts` calls `gatherFeatures`.
  2. Have `initProject` accept `fs: Pick<WriterFiles, 'mkdir' | 'writeFile' | 'rename'> = NODE_FILES` and write each file with the same temp-file-plus-rename as `writeGenerated`. Export the helper from `write.ts` as `writeAtomic(fs, path, text)`.
- **Risk**: Low. No output change; init still fails the same way, but leaves no half-written file.
- **PR size**: ~110 lines.

#### Accepted trade-offs (checked, not reported as defects)

- **`rules.ts:20` and `generate/code.ts:50` read package files through `assets.ts`.** As a result the public `compileManifest` does one sync, memoized `readFileSync` of `standard.manifest.yaml` and `runtime.ts`. With a no-build tsx package this is the reasonable choice. The reads are immutable package assets, centralized in one module and read once. Injecting them would only matter for a browser or bundled target, which nothing in the repo asks for.
- **`compile.ts:28` uses `new Function` on transpiled checks.** It is deterministic, in-memory and intentional ("an argument and a value obey the same code").
- **`report.ts:22-36`: `lineOf` keeps a module-level cache of the last parsed manifest.** It is hidden mutable state, but keyed by text equality and so referentially transparent. (There is also a stray duplicated doc comment at `report.ts:121-122`.)
- **`project.ts:27`: `samePath` reads `process.platform`.** It is in the shell and injected into the pure `resolveProject` as `same`. This is exactly right.
- **`cli.ts:66`: `process.env['URN_FORGE_DEBUG']`.** It is in the outermost shell, so acceptable. It could be added to `CliIo` if tests ever need it.
- **The `GitReadError` thrown through the `TreeReader` port** (`git.ts:21`, caught in `verify/base.ts:47`) is a documented part of the port contract and is converted to a result value at the boundary.

#### Domain health score: 8 / 10

The FC/IS discipline is unusually strong for a CLI. Exit codes are return values. All I/O goes through `CliIo`, and ambient globals are confined to `entry.ts`/`cli.ts`. Decisions (`resolveProject`, `planGenerated`, `planInit`, `summarizeVerify`, `baseContract`) are pure, injected and unit-tested, and the self-hosted harness checks urn-forge's own decisions at runtime. Command handlers are small (21-88 lines). I found no core module that prints, exits, reads the clock or spawns processes. The deductions are for:
- B1: one verified correctness gap at the shell boundary. On a partial write failure the JSON report says no file was written when one was.
- B2, B3, B5: spots where the stated "decide in a pure module, the command only gathers and renders" rule has slipped. The `diff` verdict is in the handler, gate 4 does I/O, and the verify summary parses another module's prose.
- B4, B6, B7: small dependency-direction leaks and dead code that `noUnusedLocals` would catch, plus an inconsistent FS abstraction.

All findings are Low risk and fit in PRs under 250 lines.

---

### Agent C: startup latency, I/O and resource use in `urn-forge`

Scope: startup latency, I/O streaming, resource efficiency, signals, child processes, temp files and atomic writes. The audit was read-only: no repo file was changed. All experiments ran from scratch copies under a temporary scratch folder (not kept).

Environment: Node v22.23.5, tsx 4.23.15 (esbuild 0.28.2), typescript 5.9.3, Linux. Timings are wall-clock from bash `date +%s%N` over 5–8 runs, warm OS cache. Profiles come from `node --cpu-prof`. Module graphs come from a `registerHooks` resolve tracer, the same technique `tests/startup.test.ts` uses.

#### Baseline timings

| Scenario | Median wall time | Notes |
|---|---|---|
| `node -e 0` (floor) | ~25 ms | |
| `urn-forge --version` | ~70 ms | tsx `register()` takes ~40 ms of this. A plain-JS fast path measured **~32 ms**. |
| `urn-forge --help` | ~70 ms | Loads no typescript, cucumber or yaml (traced). |
| `--version` with a cold tsx cache (`TMPDIR` set to an empty dir) | ~155 ms | One-time esbuild transform per machine. |
| `urn-forge init` (empty dir) | ~120 ms | Loads `yaml` (~22 ms) only for two regex constants. |
| `urn-forge compile` (starter project) | ~300 ms | ~200 ms of it is loading TypeScript plus `transpileModule`. |
| `compile` with `NODE_DISABLE_COMPILE_CACHE=1` | ~420 ms | The compile cache in `bin` saves ~110 ms. |
| `urn-forge verify` (starter, gate-1 cache warm) | ~1050 ms | ~730 ms CPU inside typescript.js. |
| `verify`, gate-1 cache removed each run | ~1150 ms | The incremental cache saves ~100 ms. |
| `verify`, starter without `@types/*` in node_modules | ~760 ms | Automatic `@types` inclusion costs ~330 ms. This comes from the project's tsconfig, not a tool defect. |
| `verify`, **4 domains** (same starter ×4) | **~2600 ms** | Scales linearly: lib and `@types` are parsed and bound again for each domain (C1). |
| `verify --config self/urn-forge.config.ts` | ~2000 ms | |
| `... --base HEAD` | ~2280 ms | Spawns `git` 20 times: 16 of them are `git show`, one per feature (C5). |

The CPU profile of a starter `verify` (1266 ms of samples) breaks down as: typescript.js 727 ms, GC 138 ms, `source_map_cache` 47 ms (C3), CJS loader 44 ms, tsx 37 ms, yaml parse and compose ~20 ms.

#### What is already done well (verified)

- **Lazy command loading.** `bin` → `entry.ts` → `usage.ts` answers `--help`, `--version`, an empty command line and unknown commands without loading `cli.ts`, any command, typescript or cucumber. I traced this: only tsx, esbuild's JS shim and 4 `file:` modules load. `tests/startup.test.ts` guards it and also checks that src and self have no runtime import cycle. Commands load through `await import()` in `cli.ts:47-54`.
- **TypeScript loads lazily, through `require`** (`src/ts.ts`, a Proxy that loads on first property access). The CJS path avoids the ESM cjs-module-lexer re-scan of the 9 MB file.
- **`module.enableCompileCache()`** in `bin/urn-forge.js:7` saves ~110 ms on `compile` (measured).
- **The gate-1 incremental cache** (`verify/completeness.ts:36-96`): versioned key (urn-forge and TS version, tsconfig and core path), temp file plus rename, a corrupt cache is removed and retried, and an unwritable cache is ignored. `tests/cache.test.ts` covers these cases. Measured gain is ~100 ms on a small core.
- **Gate 2 reuses gate 1's program** when there is no shell (`boundary.ts:222`). When there is a shell, its host returns gate 1's already-parsed `SourceFile`s (`boundary.ts:192-200`), so it never builds a second full TS program. Both gates share one cached `getTypeChecker()`.
- **Atomic writes for generated files** (`write.ts:177-198`): content is compared first, so unchanged files are not rewritten and mtimes do not churn. Each write goes to a temp file in the same directory, then a rename. Leftover temp files from a killed run are removed on the next compile, and the drift gate ignores them (`isGenerated` does not match `.x.generated.ts.<pid>.tmp`).
- **Output handling.** EPIPE and `ERR_STREAM_DESTROYED` are swallowed, and any other stdout error becomes a one-line message and exit 1 (`bin:11-17`). The bin sets `process.exitCode` and never calls `process.exit()`, so async pipes (macOS) flush. JSON mode writes one `JSON.stringify` (`report.ts:100`). Text mode writes about one line per gate or problem, so there is no write-amplification problem.
- **git runs safely**: `execFileSync` with an argv array (no shell), `stdin: 'ignore'`, a 64 MB `maxBuffer`, and a non-zero exit is kept apart from a spawn failure.
- **Whole-file reads are the right choice here.** Inputs are small: the largest real manifest is self at 73 KB, all 17 self features total ~54 KB, and the largest generated file is 296 KB. The YAML and Gherkin parsers and the TS compiler need the whole text anyway, and `lineOf`/drift need random access. Streaming would add complexity for no measurable gain. **I do not recommend it.**
- **Signals.** There are no SIGINT or SIGTERM handlers, and that is a sound choice for a short-lived CLI. The default action kills the process, the atomic rename guarantees no half-written generated file, and the next compile removes stale temp files. Ctrl-C reaches the whole foreground process group, so a running `git` dies with it.

#### Findings

##### C1. Multi-domain `verify` parses and binds lib.d.ts and `@types` again for every domain

- **Where:** `src/commands/verify.ts:43-50` (loop calls `coreProgram` per domain), `src/verify/completeness.ts:55-96` (`createIncrementalCompilerHost` / `createProgram` with a fresh host each time).
- **Anti-pattern:** each domain gets a new compiler host with no shared `SourceFile` cache. Every domain therefore re-reads, re-parses and re-binds the same `lib.es2023.*.d.ts`, `@types/node` and `node_modules` declaration files, even though all domains share one `p.tsconfigPath`, so their compiler options are identical.
- **Evidence:**
  - A 4-domain copy of the starter takes ~2600 ms, against ~1050 ms for one domain. The profile shows `coreProgram` at 1970 ms, `createSourceFile` at 1101 ms and `getTypeChecker` (binding) at 518 ms.
  - I prototyped the fix with the TS API on the same 4 cores (`scratchpad/agentC/share.cjs`): four programs plus diagnostics take **2394 ms without sharing and 1083 ms with a shared `getSourceFile` cache**. Diagnostics are identical (0 in each). Domains 2–4 drop from ~550 ms to ~90 ms each.
- **Remediation:** build one cache per `verify` run and pass it in through `CoreOptions`. It is the same pattern `boundary.ts` already uses.
  ```ts
  // completeness.ts
  export type SourceFileCache = Map<string, TS.SourceFile>;
  function sharing(host: TS.CompilerHost, cache?: SourceFileCache): TS.CompilerHost {
    if (!cache) return host;
    const base = host.getSourceFile.bind(host);
    host.getSourceFile = (name, lang, onError, create) => {
      const key = `${name}\0${typeof lang === 'object' ? `${lang.languageVersion}/${lang.impliedNodeFormat}` : lang}`;
      let sf = cache.get(key);
      if (!sf && (sf = base(name, lang, onError, create))) cache.set(key, sf);
      return sf;
    };
    return host;
  }
  // incremental(): const host = sharing(ts.createIncrementalCompilerHost(options), cache);
  // non-incremental: ts.createProgram({ rootNames, options, host: sharing(ts.createCompilerHost(options), cache) })
  // verify.ts: const sourceFiles = new Map(); ... coreOptions = { ..., sourceFiles }
  ```
  Key the cache on the parsed options. All domains of one config share one tsconfig today, but a per-domain tsconfig would need its own map. Only cache files outside the domain dirs, or cache everything; the files are read once per process either way.
- **Risk:** Low–Medium. Sharing bound `SourceFile`s across programs with identical options is how tsserver's DocumentRegistry and watch mode work. Output does not change; test this with the existing two-domain test in `cache.test.ts` plus a golden multi-domain run.
- **PR size:** ~50 lines plus ~30 lines of test.

##### C2. `compile` (and `diff`) load the whole TypeScript compiler only to strip types from the in-process checks module

- **Where:** `src/compile.ts:26-29` (`checksOf` → `ts.transpileModule`), called from `checkArguments` at `compile.ts:37-40` for the standard rules and again for the model's own rules.
- **Anti-pattern:** `compile` needs no type checking, yet on any manifest whose rules take arguments (the starter included) it pays for requiring typescript.js (~70–140 ms with the compile cache, ~320 ms without) plus a first `transpileModule` (~55 ms; later calls ~14 ms). The standard checks module is the same on every run of a given urn-forge version, yet it is re-transpiled on every run.
- **Evidence:** in the compile CPU profile (385 ms total), `checkArguments` → `checksOf` takes **193 ms**: `require` 139 ms and `transpileModule` 76 ms. Wall time is ~300 ms, against ~120 ms for `init`, which does similar YAML and template work. esbuild (already loaded by tsx) is not a drop-in replacement: it rejects the `(() => { export interface … })` wrapper, which TS tolerates (tested).
- **Remediation:** keep a content-addressed cache of the transpiled JS, with the same placement rules as the gate-1 cache. It lives in `node_modules/.cache/urn-forge/` and is written only where that node_modules exists, through a temp file and a rename, and is ignored when unreadable:
  ```ts
  function transpileChecks(source: string, cacheDir?: string): string {
    const key = createHash('sha256').update(`${VERSION}\n${tsVersion()}\n${source}`).digest('hex').slice(0, 16);
    const file = cacheDir && join(cacheDir, `checks-${key}.js`);
    if (file) try { return readFileSync(file, 'utf8'); } catch {}
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    if (file) writeCacheAtomically(file, js); // reuse completeness.ts writeCache
    return js;
  }
  // tsVersion(): read require.resolve('typescript/package.json') with JSON.parse, which does not load the compiler
  ```
  The cache key includes the source text, so a stale hit is impossible. A longer-term alternative is for `generate/code.ts` to emit a types-free variant of `checkFunctions` and `runtimeSource`, which would remove the TS dependency from `compile` altogether. That is a larger change and touches the "same code as the generated file" invariant.
- **Expected gain:** on a warm run, `compile` drops from ~300 ms to ~100 ms (typescript never loads). `verify` gains little, since it loads TS for gate 1 anyway.
- **Risk:** Low. A cache miss falls back to today's path. Needs one test showing that a warm run gives byte-identical generated output and that a corrupt cache file is ignored.
- **PR size:** ~60 lines plus ~40 lines of test. `compileManifest` needs a `cacheDir` parameter threaded through from `project.ts`, or a module-level setter.

##### C3. tsx turns on Node source maps for the whole process, so every dependency with a `sourceMappingURL` pays a line-length scan at load

- **Where:** `bin/urn-forge.js:19` (`register()`; tsx calls `process.setSourceMapsEnabled(true)`, confirmed: `false` before, `true` after). The biggest victim is the lazy `require('typescript')` in `src/ts.ts:13`, because typescript.js (9.1 MB) ends in `//# sourceMappingURL=typescript.js.map`. Node's `maybeCacheSourceMap` then runs `lineLengths()` over the whole file, even though the `.map` file is not shipped.
- **Evidence:**
  - In-process timing with tsx registered: `require('typescript')` takes **101–131 ms with maps on, against 68–79 ms with maps off** (6 runs each). `@cucumber/gherkin`, `@cucumber/messages` and `yaml` together take 61–70 ms against 54–57 ms.
  - In the compile profile, `maybeCacheSourceMap` → `lineLengths` costs 39 ms.
  - End to end, using a scratch copy of the bin with maps turned off after `register()` (8 runs): `compile` median 301 → 282 ms, `verify` 1103 → 1052 ms.
- **Remediation** (choose one):
  1. Targeted, the smallest change, in `src/ts.ts`:
     ```ts
     get: (_t, key) => Reflect.get((loaded ??= withoutSourceMaps(() => createRequire(import.meta.url)('typescript'))), key)
     const withoutSourceMaps = <T>(load: () => T): T => { const was = process.sourceMapsEnabled; process.setSourceMapsEnabled(false); try { return load(); } finally { process.setSourceMapsEnabled(was); } };
     ```
  2. Broader, in the bin: `register(); if (!process.env.URN_FORGE_DEBUG) process.setSourceMapsEnabled(false);`. The stacks printed under `URN_FORGE_DEBUG` keep mapped line numbers. Without it, no stack is printed, so nothing visible is lost.
- **Risk:** Low. Option 1 touches only the load of a third-party file whose map does not exist.
- **PR size:** ~10 lines for option 1. Optionally add a test asserting that `process.sourceMapsEnabled` is restored.

##### C4. A concurrent `compile` deletes another process's in-flight temp file, and gate-1 cache temp files are never cleaned

- **Where:** `src/write.ts:136` and `write.ts:197` (`for (const name of (await fs.readdir(dir)).filter(isTemporary)) await fs.rm(...)`). Also `src/verify/completeness.ts:46-48` (`${path}.${pid}.tmp`).
- **Anti-pattern:** the cleanup removes every `.<name>.<pid>.tmp` in the output directory, including files that belong to a *live* sibling process (for example editor-on-save plus a manual run, or a monorepo task runner that runs two compiles over the same output dir). That sibling's `rename` then fails with ENOENT and exits 1 with `io-error`. Separately, a `verify` killed between `writeFileSync` and `renameSync` of the tsbuildinfo leaves a temp file in `node_modules/.cache/urn-forge` that nothing ever removes. That one is harmless and about 43 KB, but it accumulates.
- **Evidence:** reproduced with `scratchpad/agentC/race.mts`. Process A's injected `writeFile` writes its temp file, then waits while process B runs a normal `writeGenerated` on the same directory. Output: `B done`, `A failed: ENOENT rename`.
- **Remediation:** remove a temp file only when its owner is gone, and make names unique within a pid:
  ```ts
  const TEMP = /^\..+\.generated\.(ts|sql)\.(\d+)(?:\.[0-9a-f]+)?\.tmp$/;
  const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
  for (const name of await fs.readdir(dir)) {
    const m = TEMP.exec(name);
    if (m && (Number(m[2]) === process.pid || !alive(Number(m[2])))) await fs.rm(join(dir, name));
  }
  // temporary = join(dir, `.${entry.name}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  ```
  Apply the same sweep to `*.tsbuildinfo.<pid>.tmp` in `writeCache`. Also catch a failed `rename` and `rm` the temp file so the process does not leak its own temp file on error.
- **Risk:** Low. It only narrows what gets deleted. `process.kill(pid, 0)` works on Windows too. A recycled pid can only make cleanup more conservative, never destructive.
- **PR size:** ~30 lines plus ~30 lines of test (use the existing `WriterFiles` injection).

##### C5. `git` subprocesses have no timeout or prompt guard, and there is one spawn per feature file

- **Where:** `src/git.ts:15` (`execFileSync('git', args, { cwd, encoding, stdio, maxBuffer })`), and `src/verify/base.ts:34-39`, which calls `reader.show` once per `.feature`.
- **Anti-pattern:**
  - **No `timeout`, and no `GIT_TERMINAL_PROMPT=0`.** In a partial or blobless clone (for example `actions/checkout` with `filter: blob:none`), `git show <base>:<path>` triggers a lazy fetch from the promisor remote. That fetch can block on network or credentials. git opens `/dev/tty` for prompts even with stdin ignored, so on a developer terminal `verify --base` appears to hang with no explanation. `execFileSync` blocks the event loop, so nothing else can intervene.
  - **N+4 process spawns per domain.** Measured on self (16 features): 20 `git` execs (strace). 16 `execFileSync('git', ['show', …])` calls cost **49 ms**, against **4 ms** for one `git cat-file --batch` fed the same 16 `HEAD:path` lines. This is minor at 16 features but grows linearly.
- **Remediation:**
  ```ts
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
    timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
  ```
  A timeout leaves `status === null`, so the error already falls into the `GitReadError` branch, and gate 5 reports "cannot read the contract" with no new plumbing. Make the message mention the timeout when `error.code === 'ETIMEDOUT'`. Optionally add `showMany(ref, paths)` to `TreeReader`, implemented with `execFileSync('git', ['cat-file', '--batch'], { input: paths.map(p => `${ref}:${p}`).join('\n') })` and a parser for its `<sha> blob <size>\n<bytes>\n` framing.
- **Risk:** Low for timeout and env. A too-small timeout could fail a very slow but legitimate fetch, so 60 s is generous, and it could be overridable via `URN_FORGE_GIT_TIMEOUT_MS`. Batching is Medium: binary-safe framing needs Buffer parsing, and the in-memory `TreeReader` test double gains a method.
- **PR size:** ~15 lines for timeout and env; ~70 more lines for `cat-file --batch` plus tests.

##### C6. `init` overwrites the user's existing `package.json` in place (not atomic)

- **Where:** `src/init.ts:92-95` (`await writeFile(at(write.path), write.text)` for every planned write, `package.json` included; plan built at `init.ts:73-77`).
- **Anti-pattern:** `fs.writeFile` opens with `'w'` (O_TRUNC) and then writes. If the process is interrupted (Ctrl-C, SIGTERM, OOM-kill) or the write fails (ENOSPC, EIO) between truncate and write, the user's **pre-existing, hand-maintained** `package.json` is left empty or partial. This is the one place where urn-forge rewrites a file it does not own. The rest of the codebase already uses temp file plus rename for exactly this reason (`write.ts`, `completeness.ts:43-52`).
- **Evidence:** code inspection. The window is small (a few hundred bytes), but the consequence is losing the project's manifest. The full-disk case is deterministic: truncate succeeds and write fails.
- **Remediation:** route the `package.json` update, or all init writes, through the same helper:
  ```ts
  async function writeAtomic(path: string, text: string): Promise<void> {
    const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
    try { await writeFile(tmp, text); await rename(tmp, path); } catch (e) { await rm(tmp, { force: true }); throw e; }
  }
  ```
  Extract one shared `writeAtomic` into `src/write.ts` and use it from `writeGenerated`, `writeCache` and `init`.
- **Risk:** Low. On Windows, `rename` over an open file can fail with EPERM where `writeFile` would have succeeded, so keep a fallback of retrying once, then plain `writeFile` (the cross-platform agent may weigh in).
- **PR size:** ~25 lines plus ~20 lines of test.

##### C7 (minor). Small avoidable startup costs: `init` loads `yaml`, and `--version` pays for tsx

- **Where:**
  - `src/init.ts:11` imports `NAME, NAMESPACE` from `./manifest.js`, which statically imports `yaml` (`manifest.ts:5`).
  - `bin/urn-forge.js:19-21` calls `register()` (tsx) before answering `--version`.
- **Evidence:**
  - `import('yaml')` costs ~22 ms under tsx. Of `init`'s ~120 ms, yaml's 95 dist modules (190 resolve events) are loaded only to read two regexes.
  - `--version` takes ~70 ms, of which `register()` is ~40 ms. A plain-JS fast path that reads `package.json` measured ~32 ms.
- **Remediation:**
  - Move `NAME` and `NAMESPACE` (and any other pure constants) to `src/names.ts` with no imports. Re-export them from `manifest.ts` for compatibility.
  - Optionally, in the bin before `register()`: `if (argv.length === 1 && (argv[0] === '--version' || argv[0] === '-V')) { process.stdout.write(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version + '\n'); process.exitCode = 0; } else { …existing… }`. `--help` still needs `usage.ts`.
- **Risk:** Low. The version fast path duplicates one line of `usage.ts`, so add a test asserting that both give the same output. `startup.test.ts` already covers `--version`.
- **PR size:** ~15 lines for the yaml move; ~10 lines plus ~10 lines of test for the version fast path.

##### Observation (not a defect): `@types` auto-inclusion dominates gate 1 in typical projects

The starter `tsconfig.json` that `init` writes has no `compilerOptions.types`, so TypeScript includes every `node_modules/@types/*` in gate 1's program. That cost ~330 ms of ~1050 ms here (`processTypeReferenceDirective` at 348 ms in the profile). urn-forge correctly honours the user's tsconfig, so I make no change to the tool. The UX or architecture agents may still consider `"types": ["node"]` in the starter template.

#### Domain health score: **7.5 / 10**

The startup path is designed carefully and guarded by tests. `--help` and `--version` load nothing heavy, and every command loads lazily. TypeScript is pulled in through a lazy CJS `require`, V8's compile cache is on, gate 1 has a versioned, atomically written incremental cache, and gate 2 reuses gate 1's program. Generated files are written atomically, with unchanged files skipped. Output handles EPIPE and flushes correctly. Inputs are small enough that whole-file reads are the right call. The deductions are for four things:

- one real scalability problem: multi-domain `verify` repeats ~0.5 s of lib and `@types` parsing per domain, and a 4-domain run could drop from ~2.6 s to ~1.2 s;
- `compile` paying ~200 ms for a TypeScript load it only needs to strip types;
- one reproducible concurrency bug in temp-file cleanup, plus one non-atomic overwrite of a user-owned file (`package.json`);
- unguarded `git` subprocesses (no timeout or prompt suppression).

Each fix stays under 250 lines and keeps today's behaviour.

---

### Agent D report: input validation, cross-platform resilience, testability

Scope: `packages/urn-forge` (src, bin, scripts, tests), `scripts/check.mjs`, `.github/workflows/*.yml`.
I made no changes to the repo. All probes ran in a temporary scratch folder (not kept), using a project made with `urn-forge init`, with `node_modules/urn-forge` symlinked to the package.
Baseline: `npx vitest run` gives 30 files and 327 tests passed. `git status` was clean after the run.

#### Domain health score: 7 / 10

The CLI's validation and portability are in good shape:
- The config is checked against a strict schema: it must be a plain object, unknown or removed keys are refused, and empty paths are refused.
- The YAML parser is set up defensively: `uniqueKeys`, the core schema, no merge keys, only core tags, only scalar keys.
- Paths are normalised to `/` wherever they become output or git paths.
- The config is imported with `pathToFileURL`.
- git runs through `execFileSync` with argument arrays. The `^{commit}` peel blocks option injection through `--base` (probed below).
- CI already covers macOS (case-insensitive file system), Node 22 and 24, and a Turkish-locale / UTC+12:45 determinism job.
- Tests check the exit code, stdout and stderr apart, both in-process (golden files) and through the real binary.

The score loses points for these issues:
- An empty string given to a path flag is accepted. With `--out ''`, compile writes into the working directory and **deletes** `*.generated.ts` files there.
- Manifest `description` text is written into generated JSDoc without escaping, so `*/` breaks out of the comment.
- A YAML alias bomb is reported as urn-forge's own failure (exit 3) instead of a manifest diagnostic.
- There is no `.gitattributes` and no Windows CI. A Windows `autocrlf` checkout fails gate 4, and the check/test scripts assume POSIX.
- Gate 2 mixes `resolve()` and `realpathSync()` paths. Through a symlinked path, the core and generated files are counted as shell files too, and their problems are reported twice.

None of these is hard to fix. Each fits in a PR of under 150 lines.

---

#### Findings

##### D1: An empty string given to a path flag is accepted; `--out ''` deletes generated files in the working directory
- **Files:**
  - `src/options.ts:27-39` (`parseOptions`, which never checks for empty values)
  - `src/project-paths.ts:48-49` (`resolve(at.cwd, '')` gives the working directory)
  - `src/project.ts:31,33` (`--config ''` is falsy, so it is silently ignored)
  - `src/commands/diff.ts:16-20` (an empty positional argument)
  - `src/write.ts:57-74` (removes any `*.generated.(ts|sql)` it did not make)
- **Anti-pattern:** a value of `''` gets past `parseArgs` and resolves to `cwd`. The config schema already refuses `''` (`isText` in `config.ts:57`), but the flags are not checked the same way. Reproduced:
  ```
  $ echo "keep me" > important.generated.ts
  $ urn-forge compile --out ''
  unchanged  domain.generated.ts
  removed    important.generated.ts        <- user file deleted, exit 0
  $ urn-forge verify --features ''          <- reads every .feature under cwd; passes
  $ urn-forge compile --config ''           <- silently falls back to ./urn-forge.config.ts
  $ urn-forge verify --base=''              <- "gate 5 FAIL ... error  base-unreadable   is not a commit" (blank ref)
  $ urn-forge diff '' domain.manifest.yaml  <- ".  error  manifest-unreadable  the manifest is a folder"
  ```
- **Remediation:** refuse empty values when parsing, in the same way as the existing duplicate-flag check:
  ```ts
  // options.ts, in the token loop of parseOptions
  if (token.kind === 'option' && token.value === '') throw new UsageError(`--${token.name} needs a value, not an empty string`);
  // and for positionals (diff):
  if (parsed.positionals.some((p) => p === '')) throw new UsageError('an argument is an empty string');
  ```
  In `project.ts:31,33`, test `values['config'] !== undefined` instead of truthiness. That code is then unreachable for `''`, but it states the intent. Add golden/bin cases for `compile --out ''`, `verify --base ''` and `diff ''`, each giving exit 2 and stderr only.
- **Risk:** Low. Anyone relying on `--out ''` meaning "." gets a usage error, and that behaviour was a hazard anyway.
- **PR size:** about 40 lines (10 in src, 30 in tests and golden).

##### D2: Manifest descriptions are not escaped in the generated JSDoc, so `*/` injects code
- **Files:** `src/generate/code.ts:218, 233, 272, 401` (`/** ${...description} */`); also `src/generate/code.ts:325` (`source`, the manifest path, inside a `//` comment).
- **Anti-pattern:** `read.text` (`src/manifest.ts:130-134`) only requires non-empty text. The emitter puts that text into a block comment as-is. Reproduced:
  ```yaml
  total_cents:
    description: "The total */ export const pwned = 1; /*"
  ```
  ```
  $ urn-forge compile --manifest inj.yaml --out outinj      # exit 0
  outinj/domain.generated.ts:90:/** The total */ export const pwned = 1; /* */
  outinj/domain.generated.ts:104:  /** The total */ export const pwned = 1; /* */
  ```
  A description containing `\n` also becomes a raw newline inside the comment, without a ` * ` prefix. The output stays valid TS but is ugly. A manifest file name containing a newline (legal on POSIX) would break out of the `//` header line in the same way.
- **Remediation:** add one helper, used at all four sites:
  ```ts
  /** Text that is safe inside a JSDoc block comment: no closing token, one line prefix for each line. */
  const docText = (text: string): string => text.replace(/\*\//g, '*\u200b/').replace(/\r?\n/g, '\n * ');
  ```
  Alternatively, `.replace(/\*\//g, '*\\/')`, which JSDoc renders literally. For `header()`, replace `\r` and `\n` in `source` with spaces, or `JSON.stringify` it. Optionally, add a `manifest-shape` warning for descriptions that contain `*/`. Add a `generated.test.ts` case that `ts.transpileModule` gives no diagnostics for such a description.
- **Risk:** Low. Output changes only for manifests whose descriptions contain `*/` or newlines. Those already produce broken or odd TS, so golden files are unaffected (the fixture has neither).
- **PR size:** about 30 lines.

##### D3: A YAML alias bomb is reported as `internal-error` (exit 3), including when the base manifest of gate 5 contains one
- **Files:** `src/manifest.ts:231` (`document.toJS()` with no try/catch), `src/verify/base.ts:31` (`compileManifest` of the text at the base ref, rethrown at line 43), `src/cli.ts:62-67`.
- **Anti-pattern:** the `yaml` library's `maxAliasCount` guard works: it stops in about 0.1 s. But the guard throws, and the throw reaches the catch-all in `main`:
  ```
  $ urn-forge compile --manifest bomb.yaml --format json ; echo $?
  {"ok":false,"files":[],"problems":[{"code":"internal-error",...,"message":"Excessive alias count indicates a resource exhaustion attack","fix":"Report it in an issue of urn-forge..."}]}
  3
  $ git commit -am bomb (domain.manifest.yaml + alias bomb); restore the good manifest
  $ urn-forge verify --base HEAD          -> error  internal-error  Excessive alias count ...   exit 3
  $ urn-forge diff bomb.yaml domain.manifest.yaml --format json   -> internal-error, exit 3
  ```
  The user is told to file a bug, when the fault is in their input. Exit 3 also has a different meaning for CI. (Deeply nested flow collections are handled well: they give `yaml-syntax` at line 2, exit 1.)
- **Remediation:**
  ```ts
  let root: Json;
  try {
    root = document.toJS({ maxAliasCount: 100 }) as Json;
  } catch (error) {
    diagnostics.error('manifest-shape', [], `the manifest cannot be read as data: ${(error as Error).message}; write the values out instead of aliases`);
    return undefined;
  }
  ```
  The other option is to refuse aliases outright in `plainData`, with `Alias(_, node) { problem(node, 'YAML aliases (*name) are not allowed ...') }`. That matches the comment "a manifest is data, as JSON is", but it is a breaking change for manifests that use anchors. I recommend the try/catch. Gate 5 then reports "the manifest at <ref> does not compile" instead of exit 3. Add a hardening case.
- **Risk:** Low. Only the error path changes.
- **PR size:** about 30 lines.

##### D4: No `.gitattributes`, neither in the repo nor from `init`, so a Windows `core.autocrlf` checkout fails gate 4 ("byte for byte") and breaks fixture-editing tests
- **Files:**
  - the repo root (no `.gitattributes` anywhere)
  - `templates/starter/` (init writes none)
  - `src/verify/drift.ts:11-27` (exact string compare)
  - `tests/*.test.ts`: dozens of `.replace('...\n...')` edits of fixture files, for example `golden.test.ts:70,96,127` and `cli.test.ts:54,104`
- **Anti-pattern:** Git for Windows defaults to `core.autocrlf=true`, which checks out committed `*.generated.ts` with CRLF. Reproduced by simulating that checkout:
  ```
  $ sed -i 's/$/\r/' src/generated/domain.generated.ts
  $ urn-forge verify
  gate 4  drift  FAIL  1 generated file(s) compared byte for byte against src/generated
      src/generated/domain.generated.ts:1  error  drift  the generated file is not current; run urn-forge compile
  ```
  Running `compile` then rewrites the file with LF, which shows up as a whole-file diff in git. The test edits that match `'\n'` would silently not apply to CRLF fixtures, and the golden snapshots would differ.
  What works: a CRLF or BOM *manifest* compiles to a byte-identical generated file (verified with `diff`), and the generator always writes LF.
- **Remediation:**
  1. Add a repo-root `.gitattributes` with `* text=auto eol=lf` and `*.generated.ts text eol=lf`, `*.generated.sql text eol=lf`.
  2. Have `init` write a starter `.gitattributes` with `*.generated.ts text eol=lf` and `*.generated.sql text eol=lf`. Add it to the init file plan and golden.
  3. In `drift.ts`, when `existing.replace(/\r\n/g, '\n') === entry.content`, keep the failure but say "the generated file has CRLF line endings; add `*.generated.ts text eol=lf` to .gitattributes". That is a better message, and the byte-for-byte contract is unchanged.
- **Risk:** Low. Attributes only affect future checkouts, and the drift verdict is unchanged.
- **PR size:** about 60 lines, including the init golden update.

##### D5: Gate 2 compares `resolve()` paths with `realpathSync()` paths, so through a symlink the core and generated files also count as shell files and their problems are reported twice
- **Files:** `src/verify/boundary.ts:20-21` (shell files are realpath'd), `:52-58` (core files and `generated` use `resolve` only, then `f !== generated && !coreFiles.includes(f)`).
- **Anti-pattern:** two different canonical forms are compared as strings. This matters on macOS, where `/tmp` and `/var` are symlinks to `/private/...`, and in any monorepo reached through a symlink. Reproduced with `shell: ['src']`, reaching the same project through a symlink `link -> q`:
  ```
  $ urn-forge verify                                         # real path
  gate 2  boundary  PASS  1 core file(s), 0 shell file(s): 0 problem(s)
  $ urn-forge verify --config $S/link/urn-forge.config.ts     # same project via symlink
  gate 2  boundary  PASS  1 core file(s), 2 shell file(s): 0 problem(s)   # core.ts + generated counted as shell
  # with a `// @ts-ignore` in src/core.ts:
  real path:  1 core file(s), 0 shell file(s): 1 problem(s)
  symlink:    1 core file(s), 2 shell file(s): 2 problem(s)   # same problem twice
  ```
  The comparisons are also case-sensitive string compares, unlike `samePath` in `project.ts:18-28`, which folds case on darwin and win32.
- **Remediation:** canonicalise both sides the same way before comparing:
  ```ts
  const canon = (p: string): string => (existsSync(p) ? realpathSync.native(p) : resolve(p));
  const coreDir = dirname(canon(options.corePath)) + sep;
  const generated = canon(options.generatedPath);
  const coreFiles = coreProgram.getSourceFiles().map((s) => canon(s.fileName)).filter(...);
  // sourcesUnder: .map((file) => canon(file))
  ```
  Or reuse `samePath` from `project.ts` for the comparison keys, keeping the original paths for `program.getSourceFile`. Add a bin test that reaches the fixture through a symlinked config path and expects `0 shell file(s)`.
- **Risk:** Low to Medium. It changes the counts in the gate 2 summary for symlinked layouts, but only to the correct values. Golden files use real paths and are unaffected.
- **PR size:** about 40 lines.

##### D6: Windows is untested in CI, and the check/test tooling assumes POSIX
- **Files:**
  - `.github/workflows/ci.yml:29-34` (matrix: ubuntu and macOS only)
  - `scripts/check.mjs:42` (`spawnSync('npm' | 'npx', args)` with no `shell`)
  - `packages/urn-forge/scripts/test-tarball.mjs:34` (`execFile('npm' | 'npx', …)`)
  - `tests/bin.test.ts:47` (`spawnSync('sh', ['-c', …])`)
  - `tests/bin.test.ts:137,183` (`symlinkSync`, which needs Developer Mode or admin on Windows)
  - `tests/internal-error.test.ts:14` (`new URL(...).pathname` used as `cwd`)
- **Anti-pattern:**
  - On Windows, `npm` and `npx` are `.cmd` shims. `spawnSync('npm')` without `shell: true` fails with ENOENT, and since Node 18.20.2/20.12.2 spawning a `.cmd` without a shell throws EINVAL. So `npm run check` cannot pass on Windows, and every check would report "failed: …". I did not run this on Windows; this is documented Node behaviour.
  - `URL.pathname` gives `/C:/...` on Windows and percent-encodes spaces even on POSIX. Verified: `new URL('./x/', pathToFileURL('/tmp/a b/t.ts')).pathname` gives `/tmp/a%20b/x/`. So `internal-error.test.ts` breaks for any checkout path that contains a space.
  - The CLI source itself is mostly Windows-aware: it has `split('\\').join('/')` in `display`, `inTree`, `project.ts:77` and `assets.ts:35`, and `samePath` handles win32. But none of that is exercised in CI.
- **Remediation:**
  1. In `check.mjs`, use `spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })`. Do the same in `test-tarball.mjs`, or run `process.execPath` with `npm-cli.js` from `process.env.npm_execpath`.
  2. In `internal-error.test.ts:14`, use `fileURLToPath(new URL('./fixtures/booking/', import.meta.url))`, as the other tests do.
  3. In `bin.test.ts`, wrap `sh` and symlink tests with `it.skipIf(process.platform === 'win32')`, or use `spawnSync(process.execPath, …)` piped to a `head`-like reader in Node.
  4. Add `- { os: windows-latest, node: 22, quick: true }` to the matrix. This depends on D4's `.gitattributes`, otherwise the golden and drift tests fail.
- **Risk:** Low. CI and tests only, no runtime change.
- **PR size:** about 50 lines for the fixes and the matrix row. Expect follow-ups for whatever the Windows job finds.

##### D7: The `--format` pre-scan treats a value of another flag as `--format`, so the usage error is misleading
- **Files:** `src/cli.ts:13-20` (`formatOf`) and `src/cli.ts:39`.
- **Anti-pattern:** `formatOf` scans for `--format` before `parseArgs` runs, so it does not know that `--format` might be the (missing) value of the flag before it:
  ```
  $ urn-forge compile --manifest --format ; echo $?
  urn-forge compile: --format must be text or json, not ""      <- real problem: --manifest has no value
  2
  ```
  The exit code is right, but the message names the wrong flag.
- **Remediation:** in `formatOf`, skip the token that follows any string option of the command:
  ```ts
  const takesValue = new Set(Object.entries(COMMAND_OPTIONS[command]).filter(([, o]) => o.type === 'string').map(([n]) => `--${n}`));
  for (let i = 0; ...) { if (takesValue.has(arg) && arg !== '--format') { i++; continue; } ... }
  ```
  Alternatively, catch `ERR_PARSE_ARGS_*` first: run `parseOptions` inside a try, and only then validate the format.
- **Risk:** Low.
- **PR size:** about 20 lines, plus one usage golden line.

##### D8: Testability gaps: env read from global `process.env`, `.bin-*` temp dirs not ignored, several error paths without e2e tests
- **Files:** `src/cli.ts:66`, `.gitignore`, and the tests listed in the matrix below.
- **Anti-pattern:**
  - `URN_FORGE_DEBUG` is the only env var the CLI reads (verified by grep). It is read from global `process.env` inside `main`, so the test has to mutate and restore global state (`internal-error.test.ts:17,41`). Any non-empty value enables it, including `URN_FORGE_DEBUG=0`.
  - `bin.test.ts` creates `tests/fixtures/.bin-*` with `mkdtemp`, but `.gitignore` lists `.cli-*`, `.golden-*`, `.domains-*` and `.agents-*`, not `.bin-*`. An aborted run leaves untracked folders behind.
  - The e2e matrix below shows untested error paths: `tsconfig-unreadable`, `init` with an invalid `--namespace`/`--domain`, EACCES, `--base` outside a git repo end to end, `internal-error` through the real binary, empty flag values (D1), alias, CRLF and BOM manifests (D3/D4), and `compile` with an unreadable config.
- **Remediation:**
  1. Add an optional `env?: Readonly<Record<string, string | undefined>>` to `CliIo`, defaulting to `process.env`, and read `io.env?.['URN_FORGE_DEBUG']`. Treat `''`, `'0'` and `'false'` as off.
  2. Add `tests/fixtures/.bin-*/` to `.gitignore`.
  3. Add one golden case `inputs-edge.txt` covering: `verify --tsconfig nope.json`, `init --namespace Bad_Name`, `compile --out ''` (after D1), and alias, CRLF and BOM manifests (after D3). Add one `bin.test` case that runs `verify --base HEAD` in a temp folder outside git (exit 1, `base-unreadable`, empty stderr).
- **Risk:** Low.
- **PR size:** about 120 lines, mostly tests and golden.

---

#### Probed and found sound (no finding)

- **`--base` ref injection (`src/git.ts`).** `execFileSync` with argument arrays, no shell. `hasCommit` runs `rev-parse --verify --quiet <ref>^{commit}` before any `show` or `ls-tree`, and the `^{commit}` suffix makes values like `--output=/path` fail verification. Probed `--base=--output=<scratch>/pwn`: it gave `base-unreadable` and **no file was written**. `-h`, `--all`, `HEAD:file` and `HEAD^{tree}` are all refused. `ls-tree` puts `--` before the path. Hardening suggestion only, not a finding: add `--end-of-options` before `ref` in `show` and `ls-tree`, in case `hasCommit` is ever bypassed.
- **Config schema (`src/config.ts:55-81`).** Plain-object check (a Promise or class instance is refused, with a test), unknown and removed keys, empty strings, non-arrays, `domains: []`. `--config` on a folder gives `config-unreadable`; a non-TS extension gives `config-invalid` with the loader's message; a missing file gives `config-unreadable`. All exit 1.
- **Manifest YAML.** Duplicate keys give `yaml-syntax` at the line. Merge keys, non-core tags and non-scalar keys give `manifest-shape`, each with a test. A 5000-deep nesting gives `yaml-syntax` (no crash). BOM and CRLF manifests give byte-identical output.
- **Paths that are folders, files or missing.** `--manifest <dir>`: "is a folder, not a file". `--out <file>`: `io-error mkdir failed: EEXIST`, exit 1, JSON-clean. `--features <file.ts>`: `missing-input`. `--core` missing: `core-not-found`. Missing shell paths: `missing-input`. All give exit 1, not 3.
- **Path separators and URLs.** All displayed and git-tree paths are normalised (`report.ts:109`, `git.ts:27`, `project.ts:77`, `assets.ts:35`). `pathToFileURL` for config import and `fileURLToPath` for assets. `boundary.ts` uses `sep`. There is no `path.posix` misuse.
- **Case-insensitive file systems.** `samePath` uses `realpathSync.native` and folds case on darwin and win32 for domain clash detection. macOS is in the CI matrix for this reason.
- **Determinism.** A dedicated workflow under `TZ=Pacific/Chatham` and `tr_TR.UTF-8` recompiles and runs `git diff --exit-code`.
- **Writes and streams.** Writes are atomic (temp file plus rename, stale temp files cleaned). EPIPE and full-stdout handling is in `bin/urn-forge.js`, with tests.

Not verifiable on Linux: on macOS, a `--manifest` spelled with different case than on disk goes into `git show <ref>:<path>`, and git is case-sensitive. Gate 5 might then say "the manifest is new" and pass. This depends on whether `realpathSync` (JS) canonicalises case on APFS. It is worth one macOS test, not a finding.

---

#### E2E coverage matrix (command × path)

Legend:
- **G**: golden, in-process `main()`; exit, stdout and stderr captured separately, text and JSON (`tests/golden.test.ts`).
- **B**: real binary in a child process, with code, out and err asserted apart (`tests/bin.test.ts`, `hardening.test.ts`).
- **U**: in-process unit or cli test only.
- **✗**: untested.

| Command | Path | Covered | Where |
|---|---|---|---|
| compile | pass / unchanged | G, B | compile.txt; bin "compiles, verifies and diffs" |
| compile | writes + removes stale | G, U | compile-writes.txt; cli.test |
| compile | manifest diagnostic error | G, B | compile.txt; hardening (status + stderr '') |
| compile | YAML syntax / dup key | U | cli.test "YAML error at its line" |
| compile | manifest is a folder | G, B | compile.txt; bin ergonomics |
| compile | manifest missing | B (JSON keys only) | bin ergonomics |
| compile | config invalid / not plain object | G, B | compile.txt; hardening |
| compile | config unreadable | ✗ | (verify only) |
| compile | io-error ENOTDIR | B | bin D3 |
| compile | io-error EACCES / EEXIST | ✗ | |
| compile | usage: unknown/dup/foreign flag, typo | G, B | usage.txt; bin A1, ergonomics |
| compile | usage: empty flag value | ✗ | D1 |
| compile | internal-error exit 3 | U (mocked) | internal-error.test; not through bin |
| compile | internal-contract exit 3 | U | cli.test |
| compile | alias bomb / CRLF / BOM manifest | ✗ | D3, D4 |
| verify | pass | G, B | verify-pass.txt; bin |
| verify | gate 1/2/3/4 fail | G (+B gate 2) | verify-gates.txt; bin D1/ergonomics |
| verify | gate 5 pass / weaker / bad ref | G | verify-base.txt |
| verify | gate 5 outside git repo | U | base.test (in-memory reader) |
| verify | gate 5 git read failure | U | base.test |
| verify | config unreadable | G | verify-inputs.txt |
| verify | manifest unreadable | G | verify-inputs.txt |
| verify | features missing / not .feature | G, B | verify-inputs.txt; bin D1 |
| verify | shell path missing | B | bin D1 |
| verify | core missing | B (stdout only) | bin ergonomics `/dev/null` |
| verify | tsconfig unreadable | ✗ | |
| verify | two domains / symlink clash | G, B | verify-domains.txt; bin D2 |
| verify | gate 2 via symlinked path | ✗ | D5 |
| verify | CRLF generated file (drift) | ✗ | D4 |
| verify | usage: `--base` without value | G | usage.txt |
| verify | usage: `--base ''` | ✗ | D1 |
| diff | pass / breaking fail / `--report` | G, U | diff.txt; cli.test |
| diff | unreadable + invalid manifest | G, B | diff.txt; bin ergonomics |
| diff | wrong positional count, `--` handling | G, B | usage.txt; bin ergonomics |
| diff | folder / empty positional | ✗ | D1 |
| init | success | G, B (tarball script) | init.txt; test-tarball.mjs |
| init | files exist | G | init.txt |
| init | bad package.json | G, B | init.txt; bin D4 |
| init | invalid `--namespace` / `--domain` | ✗ | |
| (none) | `--help`, `--version`, `-V`, unknown command, EPIPE, unwritable stdout | B | bin "the binary", A11, ergonomics |

#### Summary table

| ID | Title | Risk | PR lines |
|---|---|---|---|
| D1 | An empty path flag is accepted; `--out ''` deletes `*.generated.ts` in cwd | Low | ~40 |
| D2 | Unescaped `*/` in descriptions injects code into the generated TS | Low | ~30 |
| D3 | A YAML alias bomb gives `internal-error` exit 3 (also via gate 5 base) | Low | ~30 |
| D4 | No `.gitattributes`; a CRLF checkout fails gate 4 and the tests | Low | ~60 |
| D5 | Gate 2 compares resolve() with realpath(); duplicates through symlinks | Low–Med | ~40 |
| D6 | No Windows CI; `check.mjs` spawns npm without shell; `.pathname` in a test | Low | ~50 |
| D7 | The `--format` pre-scan misreads a missing value of another flag | Low | ~20 |
| D8 | Testability: env via process.env, `.bin-*` not ignored, e2e gaps | Low | ~120 |

---

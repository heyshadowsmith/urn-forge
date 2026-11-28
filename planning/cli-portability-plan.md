# urn-forge plan: the same verdict on each computer

This plan builds the last group of [the CLI improvement spec](../audit/cli-improvement-spec.md): tasks 24 to 28, from findings D5, D6, D9, D11, D12 and C8. It also fixes the count of gate 2 that [the architecture plan](./cli-architecture-plan.md) found. Task 29, a cache for gate 1, is optional in the spec, and it is not in this plan.

An agent on Windows, or on a Mac, must get the verdict that an agent on Linux gets for the same project. Today CI runs only on Linux, so a difference shows first on the computer of a user.

Checked on `main` (0.2.6):

| Finding | Today |
| --- | --- |
| D5: line endings | The repository and the starter have no `.gitattributes`. A checkout with CRLF fails gate 4 with "the generated file is not current" at line 1, and `compile` writes LF back, so the user goes round in a loop. Tests that edit a fixture with `\n` in a pattern do nothing on such a checkout |
| D6: CI and scripts | CI runs on Ubuntu and Node 22 only. `scripts/check.mjs` and `test-tarball.mjs` call `npm`, `npx` and `mkdir` with no shell, which fails on Windows; `check.mjs` then prints only "--- tests failed". Two tests make a symlink of type `dir`, which needs admin rights on Windows. Determinism runs once a week, not on a pull request |
| D9: the config | A config whose default export is a Promise passes as an empty config. A config that does not load is `config-invalid`, whose fix says to "use only the options of defineConfig" |
| D11: YAML | `!!binary` gives one error for each byte; a key that is a list gives a warning of Node on stderr; a merge key `<<` gives five errors and no word about merge keys |
| D12: order | Gate 3 sorts the full paths of the features. `\` and `/` sort in different places, so the order of the problems differs between Windows and the other systems |
| C8: temporary folders | `diff-base.mjs` and `test-tarball.mjs` leave their temporary folders after Ctrl-C |
| Gate 2's count | With two domains and one shell problem, the summary of gate 2 of the second domain says "1 problem(s)", fails, and lists none |

## Decisions to confirm

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| 1 | Line endings | **A `.gitattributes` at the root (`* text=auto eol=lf`), and one in the starter, which `init` writes. `init` keeps a `.gitattributes` that exists, as it keeps `AGENTS.md`, and says which line to add** | Git then checks out LF on each system, so gate 4 and the tests see the bytes that `compile` writes |
| 2 | Gate 4 and CRLF | **When a generated file differs only by CRLF, `drift` says so: "the generated file has CRLF line endings; add `*.generated.ts text eol=lf` to .gitattributes, then run urn-forge compile"** | The message names the cause and the cure. It is the code `drift`, with a new message, so `self/` does not change |
| 3 | The CI matrix | **The full check on Ubuntu with Node 22, as today. `check --quick` on Windows and macOS with Node 22, and on Ubuntu with Node 24. Determinism also on a pull request that changes `src/`** | Each system and the newest LTS run each test. The tarball and the docs build are the same on each system, so they run once |
| 4 | The scripts | **`check.mjs` and `test-tarball.mjs` run `npm` and `npx` with a shell on Windows, make folders with `mkdirSync`, and print the error of a command that cannot start. The two scripts with a temporary folder remove it on SIGINT and SIGTERM** | The scripts that a contributor runs must run on the systems that CI checks |
| 5 | A test that needs a facility of one system | **A test that needs `/dev/null`, `chmod`, a symlink to a file, or EPIPE runs where the facility exists: `it.skipIf(process.platform === 'win32')`, with the facility named in its title. A symlink to a folder uses `junction` on Windows. The plan notes list each such test** | A skip of this kind tests what the system has, not less. Each one is in the list, so that none hides a failure |
| 6 | The config | **A default export that is not a plain object is `config-invalid`: "the config must be a plain object: export default defineConfig({ … })". A Promise is not accepted. The fix of `config-invalid` covers both of its causes: "Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types"** | One code with a fix that is true for each message. An async config would be a new feature, for no user that has asked |
| 7 | YAML | **The manifest is parsed with the core schema of YAML 1.2 and no merge keys. A tag that is not of the core schema, a key that is not a scalar, and a `<<` key are each one `manifest-shape` problem, at its line, before the document becomes values: "YAML merge keys (<<) are not allowed in a manifest; write the keys out"** | One problem that names the construct, not many that name its parts. Node then has nothing to warn about |
| 8 | Order | **Gate 3 sorts the features by the path that the output shows: relative, with `/`** | The order is the same on each system, and it is the order that a reader sees |
| 9 | Gate 2's count | **`summarizeVerify` writes the count of gate 2 after it removes a shared problem: "1 core file(s), 1 shell file(s): 0 problem(s); 1 shown under urn:demo:booking"** | The summary then agrees with the problems that it lists, and says why the gate fails |
| 10 | The version | **0.2.7** | Decision 6 changes the fix of `config-invalid` in `self/`, which gate 5 refuses at the same version |

Not in this plan: the cache of gate 1 (task 29), and a test that runs urn-forge on a file system that ignores case. The Windows and macOS cells of decision 3 run the tests of the trust plan, which check case.

## Build order

| Step | Commit | Done when |
| --- | --- | --- |
| 1 | The tests of each finding, with `it.fails`: CRLF in gate 4, the starter's `.gitattributes`, a Promise config, each YAML construct, the order of the features, and gate 2's count | They fail for the reason of their finding |
| 2 | The `.gitattributes` files, `init`, and the CRLF message of gate 4 (decisions 1 and 2) | The tests of D5 pass; the golden output of `init` names `.gitattributes` |
| 3 | The scripts and the tests of one system (decisions 4 and 5) | The check passes here; each test of one system names its facility |
| 4 | The CI matrix and Determinism on a pull request (decision 3) | The Windows, macOS and Node 24 cells pass on the pull request |
| 5 | The config (decision 6), with `self/` and 0.2.7 | The test of D9 passes |
| 6 | YAML (decision 7) | Each construct gives one problem at its line, and stderr is empty |
| 7 | The order of the features, and gate 2's count (decisions 8 and 9) | The tests of D12 and of the count pass; the golden output of two domains has the new summary |
| 8 | The docs (the CLI reference on line endings, the contributor guide on tests of one system), the plan notes, and the sabotages | The check passes |

## Sabotages

1. Remove the CRLF message of gate 4 → its test.
2. Accept a Promise as the config again → the test of D9.
3. Parse a manifest with merge keys on again → the test of D11.
4. Sort the features by the full path again → the test of D12, with paths that sort in a different order by each separator.
5. Run `npm` with no shell on Windows again → the Windows cell of CI. It cannot be run here; the notes record the run of CI that shows it.

## Risks

- **Step 4 is the first run on Windows.** It can find failures that no plan names, in the tests or in urn-forge. A failure of urn-forge gets its fix and a test in this pull request; a failure of a test gets its fix, or a skip of decision 5 when it needs a facility that Windows does not have. Each is in the notes.
- **CI takes longer.** Three more cells run the quick check in parallel; the full check stays one cell.
- **Step 2 adds a file to the starter.** The golden output of `init`, the test of the starter and the tarball test name it.

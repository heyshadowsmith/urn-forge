# urn-forge plan: the same verdict on Linux and macOS, and the last hardening

This plan builds the rest of [the v0.2.2 CLI improvement spec](https://github.com/heyshadowsmith/urn-forge/blob/1c0f19b259e56a1e24c18ca9902729ad0ba1b67d/audit/cli-improvement-spec.md) that matters without Windows: from tasks 24 to 28, findings D6 (the CI matrix, without Windows), D9, D11 and C8. It also fixes the count of gate 2 that [the architecture plan](./cli-architecture-plan.md) found.

Windows is not a target of urn-forge at this time. So these are not in the plan: the `.gitattributes` files and the CRLF message of gate 4 (D5), the Windows cell of CI and the Windows fixes of the scripts (D6), and the sort of the features by POSIX path (D12, whose order differs only with `\`). Task 29, a cache for gate 1, is optional in the spec, and it is not in this plan either.

Checked on `main` (0.2.6):

| Finding | Today |
| --- | --- |
| D6: CI | CI runs on Ubuntu and Node 22 only, and `engines` is `>=22`. macOS, whose file system ignores case by default, never runs the tests of the trust plan that check case. Determinism runs once a week, not on a pull request. `scripts/check.mjs` prints only "--- tests failed" when a command cannot start |
| D9: the config | A config whose default export is a Promise passes as an empty config. A config that does not load is `config-invalid`, whose fix says to "use only the options of defineConfig" |
| D11: YAML | `!!binary` gives one error for each byte; a key that is a list gives a warning of Node on stderr; a merge key `<<` gives five errors and no word about merge keys |
| C8: temporary folders | `diff-base.mjs` and `test-tarball.mjs` leave their temporary folders after Ctrl-C |
| Gate 2's count | With two domains and one shell problem, the summary of gate 2 of the second domain says "1 problem(s)", fails, and lists none |

## Decisions to confirm

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| 1 | The CI matrix | **The full check on Ubuntu with Node 22, as today. `check --quick` on macOS with Node 22, and on Ubuntu with Node 24. Determinism also on a pull request that changes `src/`** | macOS runs the tests of case, and Node 24 is the newest LTS that `engines` allows. The tarball and the docs build are the same on each, so they run once |
| 2 | The scripts | **`check.mjs` prints the error of a command that cannot start. `diff-base.mjs` and `test-tarball.mjs` remove their temporary folder on SIGINT and SIGTERM** | A failed check names its cause; a stopped script leaves nothing |
| 3 | The config | **A default export that is not a plain object is `config-invalid`: "the config must be a plain object: export default defineConfig({ … })". A Promise is not accepted. The fix of `config-invalid` covers both of its causes: "Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types"** | One code with a fix that is true for each message. An async config would be a new feature, for no user that has asked |
| 4 | YAML | **The manifest is parsed with the core schema of YAML 1.2 and no merge keys. A tag that is not of the core schema, a key that is not a scalar, and a `<<` key are each one `manifest-shape` problem, at its line, before the document becomes values: "YAML merge keys (<<) are not allowed in a manifest; write the keys out"** | One problem that names the construct, not many that name its parts. Node then has nothing to warn about |
| 5 | Gate 2's count | **`summarizeVerify` writes the count of gate 2 after it removes a shared problem: "1 core file(s), 1 shell file(s): 0 problem(s); 1 shown under urn:demo:booking"** | The summary then agrees with the problems that it lists, and says why the gate fails |
| 6 | The version | **0.2.7** | Decision 3 changes the fix of `config-invalid` in `self/`, which gate 5 refuses at the same version |

## Build order

| Step | Commit | Done when |
| --- | --- | --- |
| 1 | The tests of each finding, with `it.fails`: a Promise config, each YAML construct, and gate 2's count | They fail for the reason of their finding |
| 2 | The CI matrix, Determinism on a pull request, and the scripts (decisions 1 and 2) | The macOS and Node 24 cells pass on the pull request |
| 3 | The config (decision 3), with `self/` and 0.2.7 | The test of D9 passes |
| 4 | YAML (decision 4) | Each construct gives one problem at its line, and stderr is empty |
| 5 | Gate 2's count (decision 5) | Its test passes; the golden output of two domains has the new summary |
| 6 | The docs (the CLI reference on the YAML that a manifest allows), the plan notes, and the sabotages | The check passes |

## Sabotages

1. Accept a Promise as the config again → the test of D9.
2. Parse a manifest with merge keys on again → the test of D11.
3. Count the problems of gate 2 before the shared ones are removed again → its test, and the golden case of two domains.
4. Make a test pass only where the file system keeps case → the macOS cell of CI. It cannot be run here; the notes record the run of CI that shows it.

## Risks

- **Step 2 is the first run on macOS.** It can find a failure that no plan names. A failure of urn-forge gets its fix and a test in this pull request; each is in the notes.
- **CI takes longer.** Two more cells run the quick check in parallel; the full check stays one cell.

## What was built

| Step | Result |
| --- | --- |
| 1 | `tests/hardening.test.ts`: a Promise config, each YAML construct, Node's warning, and gate 2's count, each an `it.fails` until its step |
| 2 | CI: the full check on Ubuntu with Node 22, and the quick check on macOS with Node 22 and on Ubuntu with Node 24. Determinism on a pull request that changes `src/`. `check.mjs` names the error of a command that cannot start. `test-tarball.mjs` and `diff-base.mjs` remove their temporary folder on SIGINT and SIGTERM |
| 3 | A default export that is not a plain object is `config-invalid`, and the fix of `config-invalid` covers both of its causes. The package and `self/` are 0.2.7 |
| 4 | A manifest is parsed with the core schema and no merge keys. A tag that is not of the core schema, a key that is not a scalar, and `<<` are each one `manifest-shape` problem at its line |
| 5 | Gate 2 counts the problems that it lists: "0 problem(s); 1 shown under urn:demo:booking" |
| 6 | The manifest reference says which YAML a manifest allows; the CLI reference says that the config must be a plain object |

Changes from the plan:

- **A handler of a signal needs an event loop that turns.** The first handlers did nothing: both scripts ran each command with a synchronous call, so Node ran the handler only after the script ended, and a handler of SIGINT would even have kept Ctrl-C from stopping the script. The slow commands of both scripts now run asynchronously. A run of the tarball test, stopped with SIGTERM during `npm run verify`, removed its folder and ended with exit 143.
- **The tarball test read the name of the tarball from stdout and stderr.** The asynchronous `run` first joined the two streams, so the name came from a line of npm's notices. It reads stdout alone.
- **The first macOS run found a test of one system.** The test of a full stdout wrote to `/dev/full`, which macOS does not have, so `sh` refused the redirection before urn-forge ran. It now opens stdout for reading only (`1</dev/null`), so each write fails on Linux and on macOS, through the same handler. With the message of the handler removed, the test fails.
- **An anchor and its alias still work.** They are plain data; only the merge key `<<` builds a map from another map.

The sabotages, each caught:

1. A Promise accepted as the config → the test of D9.
2. Merge keys on, and no check of `<<` → the test of the merge key.
3. Gate 2 counted before the shared problems are removed → its unit test, and the golden case of two domains.
4. A test that runs only on one system → the macOS run of CI, which failed the test of `/dev/full` (see above).

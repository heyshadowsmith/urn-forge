# urn-forge plan: one source for each number, a boundary with no list, and a manifest named for its domain

Dec 1, 2026

This plan builds three upgrades from the evaluation of Echolocation, the first project with seven domains, and a new name for the files of a domain.
Echolocation passes each gate, and runs the harness in the game at each frame.
The evaluation found that each number of its tuning is in two places, that gate 2 does not check the game logic between the shell and the cores, and that its own docs name only its first domain.

## What is in

| Group | What changes |
| --- | --- |
| 1. The arguments of the rules in the generated file | The generated file exports `Arguments`: the argument of each parameter of each rule where the manifest applies it. A core reads a number of its tuning from the contract, so the number is in one place |
| 2. A boundary with no list | Gate 2 finds the shell itself: each file of the tsconfig that imports a core or its generated file. The `shell` option of the config is gone |
| 3. A manifest named for its domain | The manifest of a domain is `<domain>.manifest.yaml`, and its generated file is `<domain>.generated.ts`. A manifest whose file name is not the domain of its header is the error `manifest-name` |
| 4. The guides | The guide for pnpm: the build of esbuild. The starter's `AGENTS.md` names the config as the list of the domains |

## What is out

- A warning for a rule that copies a number of the core.
  It cannot tell a number of the design from a copy; the methodology says when to use a parameter.
- A generated helper for a failed result at run time.
  Its shape is a choice of the app: an event, a log or an error.
  The methodology shows the pattern of Echolocation.

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | The shape of `Arguments` | One object, by place: `Arguments.definitions.<definition>.<rule>`, `Arguments.outputs.<operation>.<output>.<rule>` and `Arguments.operations.<operation>.<rule>`, each a map of its parameters to their arguments, `as const`. Only a rule with a parameter is there |
| 2 | One rule applied two times at one place | The two uses do not have one key in `Arguments`. If the compiler allows it today, the second use is a `manifest-shape` error, as the argument of a place must be one value |
| 3 | The shell of gate 2 | Each file of the tsconfig of gate 1 that imports the core or its generated file, and is not a core file. A file that imports no core cannot call one, so it needs no check. A test that the tsconfig leaves out is not a shell file |
| 4 | `shell` in a config | `config-invalid`, with a message that says gate 2 finds the shell itself. A breaking change, so 0.4.0 |
| 5 | A shell that is empty | No problem: a domain with no shell file has nothing to call its core wrongly. The summary of gate 2 gives the count, as today |
| 6 | The name of the manifest | `<domain>.manifest.yaml`, with the domain of the header in lower snake case. Another name is the error `manifest-name` of `compile`, `verify` and `test`. `diff` takes any two paths, such as an old manifest from git in a temporary folder, so it does not check the name |
| 7 | The default manifest | With no `--manifest` and no `manifest` in the config, the one `*.manifest.yaml` file in the folder (of the config, or the working folder). No such file, or more than one, is `manifest-unreadable`, with the names of the files that are there |
| 8 | The generated file | `<domain>.generated.ts`. `compile` removes `domain.generated.ts` as a file that no domain gives, as it removes each orphan today |
| 9 | The version | 0.4.0: a config with `shell` and a manifest named `domain.manifest.yaml` now fail |

## Migration from 0.3

1. Rename each `domain.manifest.yaml` to `<domain>.manifest.yaml`, and its `manifest` in the config.
2. Remove `shell` from the config.
3. Run `urn-forge compile`.
   It writes `<domain>.generated.ts` and removes `domain.generated.ts`.
4. Change each import of `domain.generated` to `<domain>.generated`.

## Build order

One pull request: this plan, then one commit for each step, each with its tests and `npm run check` green.

| # | Step |
| --- | --- |
| 1 | `Arguments` in the generated file, with the tests and the docs |
| 2 | Gate 2 with no `shell`: the importers of the core as its shell |
| 3 | The names: `<domain>.manifest.yaml` and `<domain>.generated.ts`, `manifest-name`, the default manifest, `init`, `self/`, the fixtures and the docs |
| 4 | The guides: pnpm, the starter's `AGENTS.md`, the methodology (parameters for a number of the design, and the pattern of a failed result at run time) |
| 5 | The notes, the sabotages and 0.4.0 |

## Acceptance

- The core of the booking fixture reads a bound of its manifest from `Arguments`, and the type of the value is the literal of the manifest.
- A shell file that calls a core directly fails gate 2, with no `shell` in the config, and a file that imports no core is not checked.
- A config with `shell` fails with `config-invalid`, and the message says why.
- `movement.manifest.yaml` with `domain: cavern` fails with `manifest-name`.
- With one `*.manifest.yaml` in the folder, `compile` finds it; with none or two, it gives `manifest-unreadable` with the names.
- `init` writes `<domain>.manifest.yaml` and `src/generated/<domain>.generated.ts`, and the starter passes `verify` and `test`.
- The tarball test passes with npm and pnpm.

## What was built

| Step | Result |
| --- | --- |
| 1 | `Arguments` in the generated file, `as const`, so that `Arguments.definitions.party_size.maximum.bound` has the type `12`. A rule applied two times at one place is `manifest-shape` |
| 2 | Gate 2 reads the files of the tsconfig of gate 1 with the pre-parser of TypeScript, and checks each one that imports a core file or the generated file. `shell` in a config is `config-invalid`, and `missing-input` is now only of the features path |
| 3 | `<domain>.manifest.yaml` and `<domain>.generated.ts`, the error `manifest-name`, and the default manifest of a folder. `init` writes the names of its domain. `self/` is `toolchain.manifest.yaml`, the fixture `booking.manifest.yaml` |
| 4 | The methodology: a rule states what must be true, a value of the design is a parameter that the code reads from `Arguments`, and the harness in production. The README and the CLI reference: pnpm and the build of esbuild |
| 5 | These notes, the sabotages and 0.4.0 |

Changes from the plan:

- **Gate 5 looks for a manifest that moved.**
  After the rename, gate 5 found no manifest at the path of the working tree at the base, and said "the manifest is new: nothing to compare".
  So a rename hid each change of the contract, also of `self/` in this pull request.
  Gate 5 now reads, in the folder at the base, the `*.manifest.yaml` with the same URN.
- **The booking fixture has its own tsconfig.**
  It used the tsconfig of the package, which includes the tests, so gate 2 found a test that calls the core of the fixture directly.
  A project has its own tsconfig, so the fixture has one too.
- **The include of a tsconfig skips a folder whose name starts with a dot.**
  Each test project is in such a folder, so each one now writes a tsconfig of its own.
  Before, the `shell` of the config named the files, and hid it.
- **urn-forge broke its own contract on the way.**
  The first `compile` of `self/` after the check of names gave `manifest-name`, as `self/` was still `domain.manifest.yaml`.
  The generated file of `self/` did not know the new code yet, so urn-forge reported `internal-contract`.
  The rename of `self/` came first after that.
- **The example of diagnostics in the CLI reference names `shipping.manifest.yaml`.**
  Its manifest is not in the repository, so the output was not run again: only the name of its file changed.
  The output of `verify` and of `--help` on that page was run again.
- **`init` fills `{{domain}}` in the paths of the starter**, as it already did in their text, so the starter has `{{domain}}.manifest.yaml`.

The sabotages, each caught:

1. `Arguments` with no entries → the test that the committed generated file is the file that `compile` gives.
2. One rule applied two times at one place accepted → the test of `Arguments`.
3. Gate 2 finds no shell file → the tests of `direct-call`.
4. Gate 2 checks each file of the tsconfig → the test of a file that imports no core, with `@ts-nocheck`.
5. `shell` an option of the config again → the test of an option that does not exist.
6. No check of the name of a manifest → the test of `manifest-name`.
7. The first of several manifests as the default → the test of the default manifest.
8. Gate 5 does not look for a manifest that moved → the test of a renamed manifest at a ref.

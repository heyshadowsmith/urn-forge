# urn-forge test command plan

Nov 29, 2026 · Draft for @Shadow Smith

`urn-forge verify` proves that the scenarios cover the contract, but it does not run them.
To run them, a project needs Cucumber and three files of glue:

- `cucumber.json`, with the paths of the features and the support code
- `register-tsx.mjs`, so that Cucumber can load TypeScript
- `features/support/steps.ts`, which calls `registerSteps` with the core and the generated file

Then the project runs `npx cucumber-js`.
That is a second tool, with its own config, its own output and its own exit codes, beside a CLI that otherwise gives one JSON contract.

This plan adds `urn-forge test`.
It runs the scenarios of each domain of the config, through the Cucumber that urn-forge already depends on, and reports each failure as a problem with a code and a fix.

## Why now

The first project outside this repository that used urn-forge with pnpm found four problems:

1. **A supply-chain hazard.**
   pnpm does not put the bin of a dependency of a dependency in `node_modules/.bin`.
   Thus `npx cucumber-js` did not find Cucumber, and it downloaded `cucumber-js@1.0.0` from npm.
   That package is a placeholder against dependency confusion.
   A package with the same name and bad code would have run with the rights of the user.
2. **Two copies of Cucumber.**
   The steps register with the Cucumber that `urn-forge/cucumber` imports.
   The runner must be the same copy, or it finds no steps.
   The project had to add `@cucumber/cucumber` as its own dependency, at the version that urn-forge uses, and keep the two the same.
3. **The paths are in two places.**
   `urn-forge.config.ts` names the features of each domain, and `cucumber.json` names them again.
   A project with several domains needs one Cucumber profile for each domain, because the steps use short names.
4. **The output is not the output of urn-forge.**
   A failed scenario prints a stack trace in the format of Cucumber.
   A `ContractViolation`, which is a bug in the core, looks the same as a scenario that expects another output.
   An agent cannot act on a `code` and a `fix`, as it can for each other failure.

## What changes for a user

```bash
npx urn-forge compile
npx urn-forge verify
npx urn-forge test
```

```text
$ npx urn-forge test
urn:tablekeeper:floor  FAIL  68 scenario(s): 66 passed, 2 failed
    domain/features/create_booking.feature:3  error  contract-violation  A party gets the smallest table that holds it: create_booking broke picks_the_smallest_table of the output booking: A smaller table is free
      fix: Correct the core so that its answer keeps the rule that the message names. Do not weaken the rule.
    domain/features/change_state.feature:29  error  scenario-failed  A party is not a no-show before 15 minutes pass: change_state answered booking, not too_early_for_no_show
      fix: If the scenario states the contract, correct the core. If it does not, correct the scenario. Do not remove the scenario.
test failed: 2 of 68 scenario(s) failed
```

```text
$ npx urn-forge test
urn:tablekeeper:floor  PASS  68 scenario(s), 204 step(s)
test passed
```

With `--format json`, stdout is one object, as for each other command:

```json
{
  "ok": false,
  "problems": [
    {
      "code": "contract-violation",
      "severity": "error",
      "domain": "urn:tablekeeper:floor",
      "file": "domain/features/create_booking.feature",
      "line": 3,
      "message": "A party gets the smallest table that holds it: create_booking broke picks_the_smallest_table of the output booking: A smaller table is free",
      "fix": "Correct the core so that its answer keeps the rule that the message names. Do not weaken the rule."
    }
  ],
  "domains": [{ "domain": "urn:tablekeeper:floor", "scenarios": 68, "passed": 66, "failed": 2, "steps": 204 }]
}
```

A new project from `urn-forge init` has no `cucumber.json`, no `register-tsx.mjs` and no `features/support/`.
Its `test:features` script is `urn-forge test`.

## The command

```text
urn-forge test [--config <file>] [--manifest <file>] [--out <dir>] [--core <file>] [--features <path>] [--name <pattern>] [--format text|json]

Runs the scenarios of each domain of the config, or of the one manifest, with the steps of urn-forge.
It runs the core of the project. It writes no file of the project.

Options:
  --config <file>    The config (default: urn-forge.config.ts, when it exists). The flags below override it
  --manifest <file>  The manifest (default: domain.manifest.yaml)
  --out <dir>        The directory of the generated files (default: src/generated)
  --core <file>      The core, which exports … satisfies DomainCore (default: src/core.ts)
  --features <path>  A .feature file, or a directory of them (default: features)
  --name <pattern>   Run only the scenarios whose name matches this regular expression
  --format <format>  text (default), or json: one JSON object on stdout, and nothing else

Exit codes: 0 each scenario passed, 1 a scenario or a problem failed, 2 wrong command line, 3 urn-forge itself failed (report it)
```

For each domain, in the order of the config, `test` does these steps:

1. It compiles the manifest in memory, as `verify` does.
   A manifest with an error stops the domain with the codes that `compile` gives.
2. It compares the generated file with the result of step 1.
   If they are different, it stops the domain with `drift`.
   The scenarios would otherwise run against an old harness, and pass or fail for the wrong reason.
3. It loads the generated file and the core through tsx, which the bin already registers.
4. It registers the seven steps of `src/gherkin/steps.ts` with the `Definitions`, `Operations`, `check` and `runOperation` of that generated file, and with that core.
5. It runs the `.feature` files of the domain with the API of Cucumber (`@cucumber/cucumber/api`), in strict mode.
6. It turns each failed scenario into one problem, at the line of the scenario.

`test` does not run gates 1 to 5.
`verify` runs them, and it does not run code of the project.
The two commands keep that split: `verify` proves the shape, and `test` proves the behaviour.

## The codes

The command reuses the codes that already have the right meaning: `usage`, `config-unreadable`, `config-invalid`, `manifest-unreadable`, each code of a manifest, `core-not-found`, `missing-input`, `feature-syntax`, `unknown-name`, `drift`, `io-error`, `internal-error` and `internal-contract`.

It adds six codes:

| Code | Meaning | Severity | Fix |
| --- | --- | --- | --- |
| `scenario-failed` | A step of a scenario failed: the operation gave another output or value, or a check accepted or rejected another value | error | If the scenario states the contract, correct the core. If it does not, correct the scenario. Do not remove the scenario. |
| `contract-violation` | In a scenario, an answer of the core broke a rule of the contract: `runOperation` gave `ContractViolation` | error | Correct the core so that its answer keeps the rule that the message names. Do not weaken the rule. |
| `core-threw` | In a scenario, the core threw an error in place of an answer | error | Give each refusal as an output with answer(), and correct the error that the message names. Do not throw from the core. |
| `core-load-failed` | The core or the generated file threw an error when it loaded | error | Correct the error that the message names, so that the core and the generated file load without an error. |
| `undefined-step` | A step is not one of the steps of urn-forge | error | Write the step with one of the step texts in the reference, or remove it. |
| `no-scenarios` | The domain has no scenario to run, or `--name` matches none | error | Add a scenario to the features of the domain, or give --name a pattern that matches a scenario. |

The message of a failure starts with the name of the scenario.
For `contract-violation` and `core-threw`, it also names the operation, the output and the rule, from the `failures` of the result.
These codes go in `src/codes.ts`, `AGENTS.md`, `docs/reference/cli.md` and `self/domain.manifest.yaml`, as each code does today.

## The model

| Part | Today | With `test` |
| --- | --- | --- |
| The Cucumber that runs the scenarios | The copy of the project, through its bin | The copy of urn-forge, through its API |
| The steps | `features/support/steps.ts` of the project calls `registerSteps` | `test` calls `registerSteps` for each domain |
| The paths of the features | `cucumber.json`, and `urn-forge.config.ts` | `urn-forge.config.ts` only |
| TypeScript | `register-tsx.mjs` of the project | The tsx of the bin |
| A failure | A Cucumber stack trace | A problem with a code, a file, a line and a fix |
| `urn-forge/cucumber` and `urn-forge/register-tsx` | The only way | Still exported, for a project that keeps `cucumber-js` |

## Decisions to confirm

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| 1 | A new command, or a flag of `verify`? | **A new command, `test`** | `verify` runs no code of the project today, and its help says that it writes nothing and only compiles. A flag would change that promise. A CI job runs `verify` and then `test`, and each one fails with its own codes |
| 2 | Which Cucumber? | **The one that urn-forge depends on (`^13.3.0`), through `@cucumber/cucumber/api`** | It is the copy that `registerSteps` uses, so the steps and the runner are always the same copy. The project needs no Cucumber of its own |
| 3 | The support code of the project | **`test` loads none.** It registers the seven steps of urn-forge only | Gate 3 reads only these steps, and it skips each other step without a problem. Thus a step of the project passes `verify` but proves nothing about the contract. `test` reports it as `undefined-step`. A project that needs its own steps keeps `cucumber-js`, which still works. The steps of the project in `features/support/` would also register the same steps two times, and Cucumber would refuse them as ambiguous |
| 4 | One domain after another: in one process, or in a child process for each domain? | **One process, with one support library for each domain** (the spike, below) | `runCucumber` takes a support library that is already built, for several runs in one process. `test` resets the builder of Cucumber, registers the steps of the domain, and builds its library. The steps of a domain hold its own generated file and core, so they do not match in another domain. A child process costs about 500 ms for each domain |
| 5 | How does `test` know that a failure is a `ContractViolation`? | **`test` keeps the last result of each scenario.** It registers the steps with a `run` and a `check` that record the result, as the scenario runs | The message of the error of a step is text for a person. The result has the `kind` and the `failures` as data, so the code and the rule come from the data and not from a parse of a message |
| 6 | Must the generated file be current? | **Yes. `test` fails the domain with `drift` before it runs a scenario** | Without this check, a change to the manifest without `compile` runs the scenarios against the old harness. The check costs one compile in memory, which `verify` already does |
| 7 | Filters | **`--name <pattern>` only** | `--name` is the filter that an agent needs to run again one failed scenario. Tags, line numbers and `--domain` can come later. `--domain` is already an option of `init`, with another meaning |
| 8 | Formatters of Cucumber (HTML, JUnit) | **Not in this plan** | The output is the report of urn-forge, in text or JSON. A project that needs a JUnit file keeps `cucumber-js` |
| 9 | Parallel scenarios | **Not in this plan** | The scenarios of the examples run in well under one second. Parallel runs add an order that is not fixed to the output |
| 10 | `urn-forge init` | **Write no Cucumber glue. Set `test:features` to `urn-forge test`** | The starter then has three fewer files, and the hazard of `npx cucumber-js` goes away for each new project |
| 11 | A project that already uses `cucumber-js` | **No change, and no warning** | `urn-forge/cucumber` and `urn-forge/register-tsx` stay. A later plan can mark them as deprecated, after `test` has had one release |
| 12 | Version | **0.3.0** | The command is new, and the files of `init` change |

## The spike (step 1)

A script ran the booking fixture and `self/` one after the other, in one process, with a support library built in memory for each: `supportCodeLibraryBuilder.reset`, `registerSteps`, `supportCodeLibraryBuilder.finalize`, then `runCucumber` with that library as `support`.

| Measure | Result |
| --- | --- |
| The booking fixture | Passed: 87 steps, 112 ms to run |
| `self/` | Passed: 672 steps, 238 ms to load its core and generated file, 234 ms to run |
| The two domains | 590 ms in all |
| The library of the booking fixture on the features of `self/` | Failed, as it must: its steps know only the operations of the booking fixture |
| A child process that loads tsx and the API of Cucumber | 465 to 548 ms, before it loads a domain |

Thus each domain runs in the process of the CLI.
A formatter of Cucumber needs a real stream as its stdout, so `test` gives it a stream that drops its output, and reads the messages of the run.

## Corrections after the review

- No tutorial is left in the repository.
  The acceptance runs `test` on the booking fixture, the starter of `init` and `self/`.
- `tests/fixtures/` has one domain.
  The test of two domains adds a second fixture domain, with other operations, in one config with the booking fixture.
- Tablekeeper is not in this repository.
  The test of speed uses the 224 scenarios of `self/`.
- The tarball test installs with npm today.
  It also installs with pnpm where pnpm is available, through corepack.
- The build is one pull request: this plan, then one commit for each step.

## Scope

**In:**

- The `test` command: its options, its help, its line in the usage and in `COMMAND_OPTIONS`.
- The six codes, in `src/codes.ts`, `self/domain.manifest.yaml`, `AGENTS.md` and `docs/reference/cli.md`.
- `test` in the `command_name` of the self manifest, and the shape of its JSON report.
- The starter of `init`, its `AGENTS.md` and the Claude Code skill.
- The pages of the docs that show `npx cucumber-js`, and the conventions in `contributing/docs-style.md`.
- The dogfood: `npm run test:features` of the package runs `urn-forge test --config self/urn-forge.config.ts`.

**Out:**

- Steps of a project, tags, formatters, parallel runs and a watch mode.
- A change to gates 1 to 5.
- The removal of `urn-forge/cucumber` or `urn-forge/register-tsx`.

## Steps

One pull request, with one commit for each step, each with its tests.

| # | Step | Depends |
| --- | --- | --- |
| 1 | Spike for decision 4: run two domains in one process and in child processes. Measure the time, and look for steps or modules that leak from one domain to the next. Write the result in this plan (done, above) | |
| 2 | `test` for one domain: the options, the help, the compile and the drift check, the load of the core, the run, and the codes `scenario-failed`, `core-load-failed`, `undefined-step` and `no-scenarios`. Text and JSON output | 1 |
| 3 | The result of each scenario as data: `contract-violation` and `core-threw`, with the operation, the output and the rule in the message | 2 |
| 4 | More than one domain, as step 1 decided | 2 |
| 5 | `--name` | 2 |
| 6 | `init`: no glue, and the new script. Update the starter `AGENTS.md` and the skill | 3 |
| 7 | The docs, the reference, `AGENTS.md`, the self manifest, and the dogfood in CI | 6 |

## Acceptance

- `npx urn-forge test` passes in the booking fixture, the starter of `init` and `self/`.
- The tarball test installs the package with npm and with pnpm, in a project that does not depend on `@cucumber/cucumber`.
  `npx urn-forge test` passes in both, and nothing is downloaded from npm.
- A golden test for each new code, in text and in JSON.
  The JSON object agrees with the report shape of the self manifest.
- A core that gives the largest table in the booking fixture fails with `contract-violation` and the name of the rule.
- A core that throws fails with `core-threw`, not with `internal-error`.
- A manifest that changed without `compile` fails with `drift`, and no scenario runs.
- A project with two domains runs the scenarios of each domain with its own core.
  A step of one domain does not match in the other.
- `urn-forge --help` and `urn-forge test --help` do not load Cucumber or TypeScript.
  The startup test guards this.
- The 224 scenarios of `self/` run in less than 1.5 s on CI.

## Risks

- **The API of Cucumber can change in a major version.**
  urn-forge pins the major version, and the tarball test runs the real API.
- **A core with side effects at load time**, for example a connection to a database, now runs inside the CLI.
  `test` says in its help that it runs the core.
  The functional core of the methodology has no such effects.
- **A `ContractViolation` that a scenario expects.**
  No step can expect one today, so this does not change.

## What was built

| Step | Result |
| --- | --- |
| 1 | The spike, above: one process, with a support library for each domain |
| 2, 3 | `urn-forge test`: `src/commands/test.ts`, `src/gherkin/run.ts` and the pure `src/gherkin/outcome.ts`. The six codes, `test_report` and the rule `a_failed_scenario_fails` in `self/`, the golden case of each code in text and JSON, and 0.3.0 |
| 4 | Two domains with other operations: each runs with its own core, and a scenario of one fails in the other |
| 5 | `--name`, also on the rows of an outline; a pattern that matches none is `no-scenarios`, and one that does not parse is `usage` |
| 6 | The starter has no `cucumber.json`, `register-tsx.mjs` or `features/support/`, and `test:features` is `urn-forge test`. The package runs `self/` with `urn-forge test` in `npm run check`. The tarball test runs `test` with npm and with pnpm |
| 7 | The pages, the reference with real output, the skill, `AGENTS.md`, the architecture page, and the startup test |

`test` runs the 225 scenarios of `self/` in 1.0 to 1.15 s here, from the start of the process to its end.

Changes from the plan:

- **`unknown-name` is not a code of `test`.** A step that names an operation that the manifest does not have fails in the step itself, so it is `scenario-failed`, with the message of the step.
Gate 3 of `verify` gives `unknown-name` for it.
- **The rule of an operation names the operation as its definition.** So the message of a contract violation is `seat_booking broke is_seated of seat_booking: …`, not `… of the output booking`.
- **The core is the export `core`, or else the one export with a function for each operation.** The plan did not say how `test` finds it.
- **The fixes of the new codes are one sentence each.** The fixes of the plan were two or three sentences, and the rule `fix_is_a_sentence` of `self/` refused them when `test` first ran on `self/`.
- **An import of the core names the version of the file.** A second run of `main` in one process loaded the old core, as Node keeps a module after its first import.
A run of the bin is one process, so this mattered only to the tests, and to a tool that calls `main` more than one time.
- **The message of a failed step has no `Error:`.** Cucumber puts the name of the error first.
- **pnpm 10 and newer stop an install when a dependency has a build script that the project did not allow.** esbuild, which tsx uses, has one, and works without it.
The tarball test gives `--config.strict-dep-builds=false`; a project with pnpm allows esbuild or turns off the check.
- **The codes of a manifest moved to `src/manifest-codes.ts`,** as `codes.ts` was over the limit of 300 lines.
- **ESLint reads `.oxlintrc.json` from the folder of its config,** so that it runs from the folder of the package too, and Prettier no longer formats `eslint-suppressions.json`, which ESLint writes.

The sabotages, each caught:

1. The outcome reads no record of the core → the test of a contract violation, and the unit test of the codes.
2. The run records no error that the core throws → the test of `core-threw`.
3. No drift check → the test of a manifest that changed after `compile`.
4. An import of the core without the version of the file → the test of two domains, whose second core changes.
5. One support library for each domain of a process → the test of the booking fixture.
6. No reset of the record of the core between scenarios → at first not caught.
A scenario that fails before it calls the core, after a scenario that broke a rule, was a contract violation.
A test of it now catches it.
7. `--name` not given to the runner → the test of `--name`.

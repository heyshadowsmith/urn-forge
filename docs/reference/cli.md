# The CLI and the config

Run `npx urn-forge <command>` in a project where URN Forge is installed.
With pnpm, let the build script of esbuild operate, as tsx needs it: add `onlyBuiltDependencies: [esbuild]` to `pnpm-workspace.yaml`, or use `pnpm approve-builds`.
This is the output of `npx urn-forge --help`:

```text
urn-forge 0.6.0: the contract of a domain, checked by its compiler, its scenarios and its gates.

Usage:
  urn-forge init    [--namespace <name>] [--domain <name>] [--format text|json]
  urn-forge compile [--config <file>] [--manifest <file>] [--out <dir>] [--format text|json]
  urn-forge verify  [--config <file>] [--manifest <file>] [--out <dir>] [--core <file>] [--features <path>] [--tsconfig <file>] [--base <ref>] [--format text|json]
  urn-forge test    [--config <file>] [--manifest <file>] [--out <dir>] [--core <file>] [--features <path>] [--name <pattern>] [--format text|json]
  urn-forge diff    <old manifest> <new manifest> [--report] [--format text|json]
  urn-forge --help | -h | help [<command>]
  urn-forge --version | -V | version

Run urn-forge <command> --help for its options.

Exit codes: 0 pass, 1 failure, 2 wrong command line, 3 urn-forge itself failed (report it)
```

`urn-forge <command> --help`, `urn-forge <command> -h` and `urn-forge help <command>` give the help of one command: its options, with their defaults, and its exit codes.
The options of a command come after the command.
Each option is given one time; `--` ends the options.

| Command | What it does |
| --- | --- |
| `init` | Writes a starter project that splits a bill. This project passes `verify`. `init` sets `"type": "module"` in `package.json`, and adds the scripts `compile`, `verify` and `test:features`. It also writes `AGENTS.md`, the instructions for coding agents, and the Claude Code skill `.claude/skills/urn-forge/SKILL.md`; it keeps each of these two that is already there. If one of its other files is already there, it writes nothing. The default values of `--namespace` and `--domain` are `app` and `starter` |
| `compile` | Writes the generated files, and shows one line for each file: `wrote`, `unchanged`, or `removed`, then its verdict: `compile passed: …` or `compile failed: …`. If the manifest has an error, it writes nothing |
| `verify` | Compiles in memory and runs the [gates](#the-gates). It writes no file of the project, and it does not run the scenarios. `test` runs them. `--base <ref>` also runs gate 5 against a git ref |
| `test` | Starts the scenarios of each domain with its core and the steps of urn-forge. Refer to [test](#test) |
| `diff` | Compares two manifests, the old one first. Refer to [diff](#diff). It does not read the config |

Each command exits with `0` on a pass (also with warnings), `1` on a failure, `2` on a wrong command line, and `3` when URN Forge itself fails (`internal-error` or `internal-contract`).
Exit 3 is a bug of URN Forge, not of your project: report it in an issue.
With `--format json`, each exit code comes with the one JSON object, also exit 3.
When URN Forge cannot write its output at all, such as on a full disk, it says so in one line on stderr and exits with `1`.

The report of a command goes to stdout: its result lines, its problems with their fixes, and its verdict. stderr gets only a wrong command line, `internal-error` and `internal-contract`, and the line that says the output cannot be written.
A wrong command line is two lines:

```text
urn-forge compile: unknown option --manfest; did you mean --manifest?
Run urn-forge compile --help for its options.
```

With `--format json`, a wrong command line is also the one JSON object on stdout, with the code `usage`, also when no command is known yet.
The help is always text.

## JSON output

With `--format json`, `init`, `compile`, `verify`, `test` and `diff` write one JSON object to stdout, and nothing else.
The exit code does not change.
Each object has each key of its command, on each path: a key that does not apply is empty, such as `files` of a `compile` that fails.
Only `from`, `to`, `breaking`, `allowed` and `why` of `diff` can be absent: they are there when both manifests compile.
The definitions `init_report`, `compile_report`, `verify_report`, `test_report` and `diff_report` of `self/reporting/reporting.manifest.yaml` in the package state each key.
URN Forge checks each object against them before it writes it.

| Key | In | Value |
| --- | --- | --- |
| `ok` | All | `true` when the exit code is `0` |
| `problems` | All | Each problem: `code`, `severity`, `file`, `line`, `path` (the keys in the manifest or the config), `domain` (the URN of its domain), `message` and `fix`. A key that does not apply is absent |
| `files` | `init` | Each file of the starter: `status` (`wrote`, `kept` or `updated`) and `path` |
| `files` | `compile` | Each generated file: `domain`, `status` and `path` |
| `domains` | `verify` | Each domain: `urn`, and each gate that ran for it: `gate`, `name`, `pass` and `summary` |
| `domains` | `test` | Each domain: `domain` (its URN), and the number of its `scenarios`, of those that `passed` and `failed`, and of their `steps`. All are `0` when a problem stopped the domain before its scenarios |
| `gates`, `warnings` | `verify` | Each gate of each domain, with its `domain`; the number of warnings |
| `from`, `to`, `breaking`, `changes`, `allowed`, `why` | `diff` | The versions, the number of breaking changes, each change (`class`, `place`, `message`), and the verdict of the versions |

A wrong command line is a problem with the code `usage`:

```json
{"ok":false,"files":[],"problems":[{"code":"usage","severity":"error","message":"unknown option --nope","fix":"Run urn-forge --help, and call the command with the arguments and options that it shows."}]}
```

## The config

URN Forge reads `urn-forge.config.ts` from the current folder, or from the file that `--config` names.
The file exports `defineConfig({ … })` from `urn-forge/config`.
The default export must be a plain object: a Promise, or another value, is `config-invalid`.
A path in the file is relative to the file.
A flag of the same name overrides the path.

| Option | Default | Value |
| --- | --- | --- |
| `tsconfig` | `tsconfig.json` | The tsconfig of gate 1, for each domain |
| `domains` | necessary | The domains of the project, each with the options below |

| Option of a domain | Default | Value |
| --- | --- | --- |
| `manifest` | the one `*.manifest.yaml` of the folder of the config | The manifest, `<domain>.manifest.yaml` for the domain of its header |
| `out` | `src/generated` | The folder of the generated files |
| `core` | `src/core.ts` | The core file, which exports a value that `satisfies DomainCore` |
| `features` | `features` | The folder of the `.feature` files |
| `shell` | necessary | The files and the folders that can import the core and its generated file. `[]` when no file uses the core |

For example, a project with two domains:

```ts
import { defineConfig } from 'urn-forge/config';

export default defineConfig({
  domains: [
    { manifest: 'billing/billing.manifest.yaml', out: 'src/billing/generated', core: 'src/billing/core.ts', features: 'billing/features', shell: ['src/routes/billing.ts'] },
    { manifest: 'shipping/shipping.manifest.yaml', out: 'src/shipping/generated', core: 'src/shipping/core.ts', features: 'shipping/features', shell: [] },
  ],
});
```

`verify` needs the config, as gate 2 checks the shell of each domain.
With no config, `compile` and `test` use one domain at the default paths.

A gap in the scenarios is always an error, so there is no option for it. `--manifest`, `--out`, `--core` and `--features` work only when the config has one domain.
Two domains with one manifest, one `out`, one `features` or one URN fail with `config-invalid`.

Your core and your shell import only the generated file.
The config imports `urn-forge/config`.
A project that keeps its own `npx cucumber-js` in place of `urn-forge test` uses `urn-forge/cucumber` (`registerSteps`) and `urn-forge/register-tsx`, which lets Cucumber load TypeScript.
For your own tools, `urn-forge` exports `loadManifest`, `compileManifest`, `generate` and the rule parser.
Because the entry points are TypeScript source, run code that imports them through a loader such as `tsx`.

## diff

`urn-forge diff <old manifest> <new manifest>` lists each change as `breaking` or `compatible`, at the URN of its part.
It fails on a breaking change, unless the new version is a new major version, a `0.x` version or a pre-release such as `2.0.0-alpha.1`. `--report` lists the changes and exits with `0` on a breaking change; a manifest that cannot be read or does not compile still exits with `1`.

The direction of a value decides the class.
Callers **send** the input and each definition in it.
Callers **receive** the outputs and each definition in them.
A definition on the two sides gets the stricter class.

| Change of a definition | Sent | Received |
| --- | --- | --- |
| New definition, or `deprecated: true` added | compatible | compatible |
| Removed definition or property; changed `type`, `items` or `identifier` | breaking | breaking |
| New property | compatible | breaking ¹ |
| New rule, or a narrower argument: it accepts less | breaking | compatible |
| Removed rule, or a wider argument: it accepts more | compatible | breaking ¹ |
| An argument that is neither narrower nor wider | breaking | breaking |

| Change of an operation or the header | Class |
| --- | --- |
| New operation; removed output; new rule of an output or operation; `compatibility` or `deprecated: true` added | compatible |
| New output | breaking ¹ |
| Removed operation; changed `input`; removed or changed rule of an output or operation | breaking |
| Changed `namespace` or `domain`; `compatibility` removed | breaking |

¹ Compatible if the new header has `compatibility: { callers: ignore-unknown }` under `manifest`.
This tells that callers ignore all data that they do not know.

More `enum` choices, or fewer `required` properties, is wider.
Some rules have the form `self <op> parameter` or `size(self) <op> parameter`, such as `minimum` or `maxLength`.
For these rules, a larger argument is narrower with `>=` or `>`, and wider with `<=` or `<`.

If `diff` cannot find the direction, the change is breaking.
An example is two regular expressions.
A change to the text of a rule is breaking at each location that uses the rule.

Before it compares, `diff` puts each argument into the text of its rule, and writes each number in one form.
Two uses with the same result are the same use, also when the rule has another name or other parameters.
Thus `output.rise == -rise` with the argument `700` is equal to `output.rise == -700.0`.

All changes to a definition that no input or output uses are compatible.
The exception is an argument that is neither narrower nor wider.

## test

`test` starts the scenarios of each domain, in the order of the config.
For each domain, it does these steps:

1. It compiles the manifest in memory, as `verify` does.
A manifest with an error stops the command.
2. It compares the generated file with the result of step 1.
If the generated file is not current, the domain stops with `drift`, and no scenario runs.
3. It loads the generated file and the core.
The core is the export `core`, or the one export with a function for each operation.
4. It starts each scenario of the features path with the steps of urn-forge.
5. It gives each scenario that fails as one problem at the line of the scenario.
The message starts with the name of the scenario.

`test` starts the core of your project, and writes no file of the project.
It uses its own copy of the test runner, so the project does not need one.
It knows only the steps of URN Forge: another step is `undefined-step`.
`--name <pattern>` starts only the scenarios whose name matches the regular expression.

This is the output of `npx urn-forge test` in the starter of `init`:

```text
urn:acme:billing  PASS  11 scenario(s), 22 step(s)
test passed
```

This is the output after a change to the core that adds 1 to each share:

```text
urn:acme:billing  FAIL  11 scenario(s): 10 passed, 1 failed
    features/split.feature:3  error  contract-violation  A bill is split into equal shares: split broke shares_add_up of split: The shares do not add up to the total
      fix: Correct the core so that its answer keeps the rule that the message names, and do not weaken the rule.
test failed: 1 of 11 scenario(s) failed
```

## The gates

```text
gate 1  completeness  PASS  tsc: 0 error(s) over src/core.ts; core satisfies DomainCore
gate 2  boundary      PASS  1 core file(s), 0 shell file(s): 0 problem(s)
gate 3  gherkin       PASS  1 feature(s), 11 scenario(s), 1/1 operation(s) run, 9 rule(s) broken
gate 4  drift         PASS  1 generated file(s) compared byte for byte against src/generated
verify passed (gates 1, 2, 3, 4)
```

Each problem of a gate is an indented line below the gate, with its fix on the next line.
The last line is `verify passed …` or `verify failed: gate <numbers>`.
If the config or the manifest has an error, no gate runs.
Gate 5 runs only with `--base <ref>`.
With several domains, the gates of each domain follow its URN, and the last line counts the domains: `verify passed (2 domains, gates 1, 2, 3, 4)`.

| Gate | It fails when | Codes |
| --- | --- | --- |
| 1. Completeness | `tsc` fails over the core with the tsconfig of the project, or no export of the core `satisfies DomainCore` | `type-error`, `core-not-satisfying`, `core-not-found`, `tsconfig-unreadable` |
| 2. Boundary | A file of the tsconfig imports the core and is not in the declared shell. A shell path does not exist, or has no TypeScript file. A shell file calls a function of the core directly. A file of the core or of the shell has `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck` | `direct-call`, `suppressed-check`, `outside-shell`, `missing-input`, `tsconfig-unreadable` |
| 3. Gherkin (the scenarios) | A step names a part that the manifest does not have. A `.feature` file does not parse. No scenario runs an operation, ends with an output, reaches a variant of a union, or breaks a rule of a definition, other than `required`. The features path does not exist. | `unknown-name`, `feature-syntax`, `uncovered-operation`, `uncovered-output`, `uncovered-variant`, `uncovered-rule`, `missing-input` |
| 4. Drift | A generated file is not the same as the file that `compile` writes now. A generated file is not there. A generated file is there, but `compile` does not write it now | `drift` |
| 5. Contract | Compared with the manifest and the features at the git ref: a rule, an output or a scenario is not there, or a rule accepts more, and the version does not allow it. A new major version, a pre-release or another `0.x` version allows it; then each change is a warning | `removed-rule`, `wider-rule`, `removed-output`, `removed-scenario`, `base-unreadable`, `base-missing` |

Gate 1 keeps a cache of its type check in `node_modules/.cache/urn-forge/` of the folder of the config, when that `node_modules` exists.
The next `verify` checks again only the files that changed, and the files that use them: on a large core, gate 1 is about half as long.
A change of a file, of a dependency or of the tsconfig is checked again, and the output is the same with the cache and without it.
Deleting the folder is always safe.
A cache that cannot be read or written is ignored.

The `uncovered-` codes are always errors.
An `Examples` row counts as one scenario.
A `type-error` names the function to correct. `TS1360` is a function that is not there, and `TS2353` is an extra function. `TS2322` is a return that is not `answer('<output>', value)` of the operation.
If an error points into a generated file, correct gate 4 first.

## Diagnostics

A problem of the config or the manifest is one line, with the line in the manifest, and a second line with the fix.
An `error` stops the command, but a `warning` does not:

```text
shipping.manifest.yaml:13  error  unknown-rule  positive is not a rule of this manifest or a standard rule
  fix: Add the rule to rules:, or correct the name to a rule of the manifest or a standard rule.
shipping.manifest.yaml:75  error  rule-guard  over_express_limit: input.express can be absent: read it after has(input.express) &&, or after !has(input.express) ||
  fix: Read an optional property only after has(): has(self.x) && self.x > 0, or !has(self.x) || self.x > 0.
```

Each code has one fix, which the output shows on the line below the problem. `node_modules/urn-forge/AGENTS.md` lists each code with its fix.

| Code | Severity | Commands | Cause |
| --- | --- | --- | --- |
| `usage` | error | init, compile, verify, test, diff | The command line is wrong |
| `config-unreadable` | error | compile, verify, test | The config file that `--config` names does not exist, or cannot be read |
| `config-invalid` | error | compile, verify, test | The config does not load, or an option is unknown or of the wrong type |
| `manifest-unreadable` | error | compile, verify, test, diff | The manifest file does not exist, or cannot be read, or the folder has no `*.manifest.yaml` or more than one |
| `manifest-name` | error | compile, verify, test | The name of the manifest file is not `<domain>.manifest.yaml`, with the domain of its header |
| `init-conflict` | error | init | init writes no file: a file of the starter is there already, or a folder of the starter is a file |
| `package-json-invalid` | error | init | init writes no file: package.json is not valid JSON, or is not a JSON object |
| `yaml-syntax` | error | compile, verify, test, diff | The file is not valid YAML, or a map has one key two times |
| `manifest-shape` | error | compile, verify, test, diff | A key that is not allowed, a key that is not there, or a value of the wrong shape |
| `unknown-definition`, `unknown-property`, `unknown-rule` | error | compile, verify, test, diff | A name that the manifest does not have |
| `type-cycle` | error | compile, verify, test, diff | A chain of `type` names goes back to its start |
| `duplicate-property`, `duplicate-output` | error | compile, verify, test, diff | A list names a property or an output two times |
| `not-an-object` | error | compile, verify, test, diff | The input or an output is not an object |
| `invalid-identifier` | error | compile, verify, test, diff | The identifier is not a required property with one value |
| `deprecated-use` | warning | compile, verify, test | A live part uses a deprecated part |
| `standard-name` | error | compile, verify, test, diff | A rule of the manifest has the name of a standard rule |
| `rule-argument` | error | compile, verify, test, diff | An argument does not agree with the parameters of the rule |
| `rule-syntax` | error | compile, verify, test, diff | The rule does not parse, or uses a form that is not in the rule language |
| `rule-type` | error | compile, verify, test, diff | A type in the rule is wrong, the rule does not give a `bool`, or `has()` reads a required property |
| `rule-guard` | error | compile, verify, test, diff | The rule reads an optional property without `has()` |
| `rule-scope` | error | compile, verify, test, diff | The rule reads a name that is not available where you apply the rule, such as `output` in a rule of a definition |
| `invalid-message` | error | compile, verify, test, diff | A message names `{x}`, but `x` is not a parameter |
| `tsconfig-unreadable` | error | verify | Gate 1 or gate 2: the tsconfig does not exist, or does not parse |
| `core-not-found` | error | verify, test | Gate 1, or test: the file of the core does not exist |
| `type-error` | error | verify | Gate 1: `tsc` finds a type error in the core, with the tsconfig of the project |
| `core-not-satisfying` | error | verify | Gate 1: no export of the core `satisfies DomainCore` |
| `direct-call` | error | verify | Gate 2: a file of the shell calls a function of the core directly, without `runOperation` |
| `suppressed-check` | error | verify | Gate 2: a file of the core, or of the shell, has `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck` |
| `outside-shell` | error | verify | Gate 2: a file of the tsconfig imports the core or the generated file, directly or through a file that exports it again, and is not in the shell of the domain |
| `missing-input` | error | verify, test | Gate 2, gate 3 or test: a shell path does not exist or has no TypeScript file, or the features path does not exist or is a file that is not a `.feature` file, so the command would check nothing of it |
| `feature-syntax` | error | verify, test | Gate 3, or test: a `.feature` file does not parse |
| `unknown-name` | error | verify | Gate 3: a step names a part that the manifest does not have |
| `uncovered-operation` | error | verify | Gate 3: no scenario runs an operation |
| `uncovered-output` | error | verify | Gate 3: no scenario of an operation ends with one of its outputs |
| `uncovered-variant` | error | verify | Gate 3: no scenario reaches a variant of a union |
| `uncovered-rule` | error | verify | Gate 3: no scenario breaks a rule of a definition |
| `drift` | error | verify, test | Gate 4, or test: a generated file is not what `compile` writes now, or it is missing, or `compile` no longer writes it |
| `base-unreadable` | error | verify | Gate 5: the folder is not in a git repository, the ref is not a commit, or git cannot read the contract at the ref |
| `base-missing` | warning | verify | Gate 5: no manifest at the ref has the URN of the domain, or the manifest there does not compile, so gate 5 compares nothing |
| `removed-rule` | by-version | verify | Gate 5: a rule of the base is gone |
| `wider-rule` | by-version | verify | Gate 5: a rule accepts more than at the base |
| `removed-output` | by-version | verify | Gate 5: an output of the base is gone |
| `removed-scenario` | by-version | verify | Gate 5: a scenario of the base is gone |
| `scenario-failed` | error | test | test: a step of a scenario failed: the operation gave another output or value, or a check accepted or rejected another value |
| `contract-violation` | error | test | test: in a scenario, an answer of the core broke a rule of the contract: `runOperation` gave `ContractViolation` |
| `core-threw` | error | test | test: in a scenario, the core threw an error in place of an answer |
| `core-load-failed` | error | test | test: the core or the generated file threw an error when it loaded, or no export of the core has a function for each operation |
| `undefined-step` | error | test | test: a step is not one of the steps of urn-forge |
| `no-scenarios` | error | test | test: the features of a domain have no scenario, or `--name` matches none |
| `io-error` | error | init, compile, verify, test, diff | A file or a folder cannot be read or written: it does not exist, it is not a folder, or the permissions refuse it |
| `internal-error` | error | init, compile, verify, test, diff | urn-forge failed in a way that it does not expect, which is a bug of urn-forge |
| `internal-contract` | error | init, compile, verify, test, diff | urn-forge broke its own contract: an answer of urn-forge does not keep a rule of a manifest of `self/`, which is a bug of urn-forge |

A severity of `by-version` is a warning when the new version allows the change, and an error when it does not.
`usage` comes as a problem only with `--format json`; as text, the usage shows.
URN Forge gives `rule-syntax` at the line of `rule:`, with the column, and the other rule errors at the line where you apply the rule; [the rule language](./manifest#the-rule-language) lists each form.
For `base-unreadable` in CI, fetch the base branch.

# Dogfooding

urn-forge uses itself.
Some of its own functions are a urn-forge domain.
Each large change starts from a target that is written before the code.
This page tells how these parts work, and what they found in the redesign of 0.2.

## `self/`: urn-forge's own domains

The folder [`packages/urn-forge/self/`](../packages/urn-forge/self) holds five domains with the namespace `urn-forge`, one for each capability of urn-forge.
Each domain has a folder with its manifest, its core, its features and its generated file.

### `contract_language`: what a manifest can say

- `check_namespace` tells if a text is a URN namespace, as the manifest reader takes it.
- `describe_standard_rule` gives a standard rule: its parameters, what it checks and what its failure says.
- `signatures_of` gives the types that a function of the rule language takes and gives.
- `judge_guards` tells if the guards of the outputs of an operation are correct, and gives each problem.
- `check_rule` tells if a rule has a name that it can have, and a failure message where it is applied.
- `find_rule_cycle` tells if a rule uses itself through the rules that it uses, and gives the cycle.
- `resolve_output` gives the definition of the value of an output, or no value.
- `compile_rule_use` compiles a small manifest in which a rule uses another rule at a place, and gives the codes of its problems.

### `contract_evolution`: what a change of a manifest does to its callers

- `judge_version_change` tells if two versions of a manifest allow a breaking change, as `diff` judges it by semver.
It answers `breaking_allowed` or `breaking_refused`, each with the reason.
- `judge_weaker_contract` tells if two versions allow a weaker contract, as gate 5 judges it: only with a new version, and only to one that `diff` would allow.
- `judge_bound_change` tells if a new bound of a standard rule, such as `minimum: 1` to `minimum: 2`, accepts fewer values, more, or the same, as `diff` and gate 5 judge it.
- `judge_rule_change` tells if a rule keeps its meaning after a change, as `diff` and gate 5 compare it.
- `find_base_manifest` gives the manifest of the tree at the base that gate 5 compares with: by its path, or by its URN.

### `verification`: the gates of `verify`

- `judge_gate` tells if a gate passes, from the problems that it found: it passes when none of them is an error.
- `find_uncovered_rules` gives the rules that gate 3 reports as `uncovered-rule`: each rule of a definition that no scenario breaks, but `required`, and no other.
- `match_step` tells which step of urn-forge a step text is, or that it is none.

### `enforcement`: what the generated harness gives a caller

- `to_type_name` gives the TypeScript type name of a definition, as the generated file does: `seat_booking` → `SeatBooking`.
A name that the generated file declares itself, such as `failure`, gets `Value` after it.
- `name_part` gives the URN of a part: `urn:demo:booking:definition:party_size`.
- `fill_message` gives the failure message of a rule use, with its arguments in place.
- `name_fault` gives the text of a failure of a call with `{ otherwise }`: the operation, a colon, and the failure message.
- `choose_output` gives the output that the guards select: the first output whose `when` is true, or else the last output.
- `describe_guard` gives what a failure says when the core gives an output whose guard is false.

### `reporting`: what the commands tell a person or an agent

- `fix_of` gives the fix of a code, the sentence that each report of the code shows.

### What the domains share

A domain cannot read a definition of another domain.
Each domain declares the terms that it needs, for example `code`, `part_name` or `rule_text`, and [`tests/self.test.ts`](../packages/urn-forge/tests/self.test.ts) keeps each copy equal to the others.
The `shared.feature` of a domain breaks each rule of the terms that it shares, as gate 3 asks for each domain.
The definitions are also the vocabulary of urn-forge, each list in the domain that owns it: each standard rule and each function of the rule language in `contract_language`, each step and each gate in `verification`, and each code in `reporting`. [`tests/self.test.ts`](../packages/urn-forge/tests/self.test.ts) keeps each list equal to its source in the package, and to the pages that name it: `AGENTS.md`, the skill and the reference.

`self/` also gives four of these items their meaning: the meaning, the severity and the fix of each code, the parameters and texts of each standard rule, the signatures of each function, and what makes each gate fail with the codes that it reports.
Each meaning is the argument of a rule of an output, a YAML map, such as `is_the_code` of `fix_of`.
The text is in two places: `self/` states it, and `src/` implements it.
The harness keeps them equal.
For example, each report of a code runs `fix_of`, so a fix in `src/codes.ts` that differs from `self/` stops the command with `internal-contract`.
Each report also sends the severity of its problem, so a problem of another severity than its code stops the command too.
The test also checks that each map has each item of its enum.
When you change a fix, a standard rule or a function, change `self/` too.

`self/` goes through the same chain as any other domain.
It has a manifest, a generated file, a core and features.
A gap in its scenarios is an error, as in each domain.
CI runs `verify` and Cucumber on it, and diffs its manifest against the base branch.

### The core calls the real functions

Each function of the core of a domain, `self/<domain>/core.ts`, calls the function that urn-forge itself uses.
It does not have a copy:

- `to_type_name` calls `typeName` from `src/generate/code.ts`.
- `name_part` calls `partUrn` from `src/urn.ts`.
- `check_namespace` calls the `NAMESPACE` test from `src/manifest.ts`.
- `judge_version_change` calls `allowsBreaking` from `src/diff/versions.ts`.
- `judge_weaker_contract` calls `allowsWeaker` from `src/diff/versions.ts`, which gate 5 also uses.
- `judge_bound_change` calls `argumentDirection` from `src/diff/classify.ts`, with the rule of the standard set.
- `fix_of` calls `fixOf` from `src/codes.ts`.
- `describe_standard_rule` reads the rule from the standard set, as `compile` does.
- `signatures_of` calls `signatures` from `src/cel/functions.ts`.
- `match_step` tests the text with `STEPS` from `src/gherkin/patterns.ts`, in their order.
- `judge_gate` calls `gatePasses` from `src/verify/gate-rules.ts`, which each gate also uses.
- `fill_message` calls `fillMessage` from `src/generate/code.ts`.
- `find_uncovered_rules` calls `uncoveredRules` from `src/verify/gate-rules.ts`, which gate 3 uses.
- `name_fault` calls `$fault`, and `choose_output` calls `$choose`, from `src/generate/runtime.ts`, which the generated file holds.
- `describe_guard` calls `guardMessage`, and `resolve_output` calls `outputDefinition`, from `src/model.ts`.
- `judge_guards` calls `guardProblems` from `src/manifest.ts`, which the manifest reader uses.
- `check_rule` calls `ruleNameProblem` and `messageProblem`, and `find_rule_cycle` calls `cycleThrough`, from `src/named.ts`.
- `judge_rule_change` puts the rules in place with `callableRules` from `src/named.ts`, and compares with `meaningOf` from `src/diff/inline.ts`.
- `find_base_manifest` calls `baseManifest` from `src/verify/base.ts`, which gate 5 uses.
- `compile_rule_use` writes a small manifest and compiles it with `compileManifest`, the compiler of `compile`.

Thus the scenarios of `self/` test the toolchain.
If a change to `typeName` or `allowsBreaking` changes a result, a scenario of `self/` fails.
The rules of the outputs also hold the functions to the contract.
For example, `stable_and_final` makes sure that `breaking_refused` never comes back for a `0.x` version or a pre-release.

### What `self/` declares, and what it does not

`self/` declares pure decisions of the toolchain, and two sets of definitions with no operation:

- **The language of a manifest**: the definition `manifest` gives each key of a manifest and its rules.
It replaces the JSON Schema of the manifest.
The reader of `compile` has its own code, so that its messages can tell what to change.
A test of `tests/agents.test.ts` keeps the two equal: `self/` accepts each manifest of the repository, and refuses each value that the reader refuses.
- **The results**: a failure, the result of `check` and of `runOperation`, a problem, and the report of each command with `--format json`.
The CLI checks each report against `self/` before it writes it, and a report that breaks it gives `internal-contract`.

`self/` does not declare the model, the rule uses or the generated code.
If it did, the compiler would depend on its own output for its core logic.

Some pure functions of urn-forge give a result that a user can see, such as a name in the generated file or a verdict of `diff`.
If you add one, think about an operation for it in `self/`.
To add one:

1. Choose the domain of the capability, and add the definitions, the rules and the operation to its manifest, `self/<domain>/<domain>.manifest.yaml`.
2. Compile `self/` with `npm run compile:self`.
3. Add the function to the core of the domain, `self/<domain>/core.ts`.
It must call the real function of `src/`.
4. Add scenarios to the features of the domain, `self/<domain>/features/`.
Coverage is `error`, so each output and each rule of a definition needs one.
5. Run `npm run verify:self` and `npm run test:features` from the root folder.

### The limit of `self/`

`self/` declares the decisions of urn-forge, not a business domain.
It cannot show how urn-forge serves one.

The rule language states each rule of `self/` exactly. `is_the_type_name` builds the PascalCase name with `split`, `filter`, `substring`, `upperAscii` and `join`, and names it with `cel.bind`.
Its list of the names that get `Value` must be the list of `src/generate/code.ts`: if one changes and the other does not, a scenario fails. `at_most_the_name_and_value` stays, because gate 5 refuses to remove a rule without a new version.

The verdicts on a version change are complete: `allows_a_breaking_change` reads the major version with `int(…split('.')[0])`, and `keeps_the_major` and `keeps_the_version_or_the_major` hold each refusal.

`self/` does not declare the direction of a new argument of `enum` and `required` yet.
The [plan of urn-forge's own contract](../planning/self-as-documentation-plan.md) adds the rest.

## The target, written first

Each large change starts with step 0: write the expected result before the code.
Then each later step changes that result, in a diff that a reviewer can read.

For the redesign, step 0 was the booking fixture, [`tests/fixtures/booking/`](../packages/urn-forge/tests/fixtures/booking).
It is a manifest that uses each construct of the [redesign notes](../planning/manifest-redesign-notes.md). `tests/target.test.ts` expected it to load with no diagnostic, and each kind of mistake to stop it with its code at its place.
At step 0, each test was `it.fails`, and `loadManifest` was a stub.
Each step of phase 1 turned its tests to `it`.
Phases 2 and 3 then added the generated file, the core, the features and the Postgres schema of the same fixture.

Then step 10 wrote `example`, `self`, `insurance` and the tutorials again in the new manifest, next to the old ones, before the switch.
Each had to compile, verify with no warning and pass its scenarios with the new compiler.

### What the targets found

A target that is written first meets the real code early.
These are some of the problems that the redesign targets found:

- **The standard set needs more of CEL.** The notes gave the CEL core and the list macros.
When the standard set was written as rules, `uniqueItems` needed `exists_one`, `pattern` and `format` needed `matches()`, and `minLength` and `maxLength` needed `size()` of a string.
CEL has `%` only for integers, so `multipleOf` applies to integers only.
The notes changed to match.
- **A step with no table.** `Then the output is "<output>"` with no table failed.
Cucumber gave its callback as the table.
It is now two steps, one with a colon and a table, and one without.
- **`+` of two strings in SQL.** A rule such as `timestamp(self.day + 'T00:00:00Z')` gave `+` in SQL, which does not join text.
It is now `||`.
- **The line of a YAML error.** A YAML error was reported at the line of the root of the manifest.
It is now at its own line.
- **The order of keys.** `Then the output is "<output>":` compared an embedded object as JSON, so the order of its keys mattered.
It now compares the keys in order.
- **The rules of a JSONB column.** The schema comment named only the rules of the column's own definition.
It now names the rules of each value inside it, such as `minimum` of a table number in a list of tables.

## Related pages

- [Add a test fixture](./add-a-fixture.md)
- [How urn-forge is built](./architecture.md)
- [Tutorial: build the shipping domain](../docs/index.md)

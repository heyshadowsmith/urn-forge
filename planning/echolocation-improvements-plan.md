# urn-forge plan: the improvements from Echolocation (0.6.0)

Dec 2, 2026

This plan builds the spec "urn-forge improvements from Echolocation": seven changes and one bug fix, in one pull request.
A project on 0.5.0 keeps working with no edit: each change adds a form or relaxes a check.
Only a person decides a new manifest version, as before.

## Build order

One commit for each step, each with its tests, its docs and `npm run check` green.

| # | Step | Spec |
| --- | --- | --- |
| 0 | This plan, with the design of Change 6 | |
| 1 | An unknown parameter definition is a diagnostic, not a crash | Bug |
| 2 | Gate 5 inlines arguments, finds a base manifest by its URN anywhere, and warns when it finds none | Change 3 |
| 3 | The rule arguments in their own generated file | Change 1 |
| 4 | `math.sqrt`, `pow`, `exp`, `sin`, `cos`, `hypot` and `math.near` | Change 4 |
| 5 | `runOperation` with `{ otherwise }` | Change 2 |
| 6 | Outputs with no value, outputs with one value, named parameters | Change 5 |
| 7 | Gate 3 does not ask for a scenario that breaks `required` | Change 7 |
| 8 | Named values and named conditions | Change 6 A, C |
| 9 | Values shared across manifests | Change 6 B |
| 10 | `when` and `otherwise` outputs | Change 6 D |
| 11 | Release notes, 0.6.0, and the acceptance checks against a copy of Echolocation | |

## Decisions where the spec meets the code

| # | Question | Decision |
| --- | --- | --- |
| 1 | Change 2 asks for `kind: 'rejected' \| 'violated'` on a failed result | A failed result already has `kind: 'InputRejected' \| 'ContractViolation'`, with that meaning. Renaming it would break each 0.5.0 caller that reads it, so it stays. Change 2 adds only the `otherwise` form |
| 2 | Gate 5 and a base manifest from before 0.5.0, with no `description` | Gate 5 reads a base manifest with no `description` as if it had an empty one. Nothing else is relaxed. A manifest in the working tree still needs one |
| 3 | The warning when gate 5 finds no base manifest | A new code, `base-missing`, a warning of gate 5. Today it is a silent pass |
| 4 | Change 7: "the type of a definition" | The type is not a rule today, and gate 3 does not ask for a scenario for it. The change is to stop asking for `required`. A test shows that the harness still rejects each wrong type |
| 5 | Change 5: a bare output name already means "an output of that definition" | A bare name, or a name with `[]`, still means that when a definition of that name exists. With no such definition, it is an output with no value. A 0.5.0 manifest reads as before |
| 6 | Change 5: rules on an output with one value | A map form of an output: `- run: { value: velocity, rules: [...] }`. The short form `- run: velocity` is the same with no rules. The map form also holds `when` (step 10) |
| 7 | Change 5: the name of an output with one value | The output has its own name, `run`, and its value has the definition `velocity`. Two outputs can have values of one definition |
| 8 | The order of the steps | As the spec. Step 10 is built after you review its design below |

## Step 1: an unknown parameter definition

`parameters: [pose_every]` with no definition `pose_every` gives `unknown-definition` at `rules.<rule>.parameters.<i>`, naming the definition.
Compile goes on to the next problems, and reports no `internal-error`.
With step 6, the same check covers a definition in a map of parameters.

## Step 2: gate 5

- **A.** For each application of a rule, gate 5 and `diff` substitute its arguments into the expression of the rule, and print the result with number literals in one form (`700` and `700.0` are equal).
  Two applications with the same printed result are the same, whatever the text of the rule or the names of its parameters.
  When they differ, the direction of a bound is decided as today.
- **D.** When the base manifest is not at the same path, gate 5 reads each `*.manifest.yaml` of the tree at the base, and takes the one whose `manifest.namespace` and `manifest.domain` are those of the domain.
  It reads only those two keys to match.
- When no base manifest matches, gate 5 gives `base-missing`, a warning, with the URN of the domain.
- The pull request records the warnings of `verify --base` on Echolocation's history from its 0.5.0 upgrade, before and after.

## Step 3: the arguments file

- `compile` writes `<out>/<domain>.arguments.ts`, which exports `Arguments`, `as const`, with the shape of today.
  It imports nothing, and holds no function.
- `<domain>.generated.ts` imports `Arguments` from it and exports it again, so each import of today works.
- Gate 2: an import of the arguments file does not make a file a shell file.
  An import of `Arguments` from the generated file still does.
- Gate 4 checks the arguments file for drift.
  `compile` removes it as an orphan, as any generated file.

## Step 4: math

| Function | Meaning |
| --- | --- |
| `math.sqrt(x)` | The square root |
| `math.pow(x, y)` | x to the power y |
| `math.exp(x)` | e to the power x |
| `math.sin(x)`, `math.cos(x)` | The sine and the cosine, in radians |
| `math.hypot(x, y)` | The length of (x, y) |
| `math.near(a, b)` | True when `\|a − b\| <= 1e-9 × max(1, \|a\|, \|b\|)` |

Each takes doubles and gives a double (`near` gives a bool), with JavaScript's `Math`.
An int argument is `rule-type`, as for `math.floor`.

## Step 5: `otherwise`

`runOperation(core, operation, input, { otherwise })` gives `{ value, output, faults }` and never a failed result.
On success, `faults` is empty.
On a failure, `value` is `otherwise`, `output` is `undefined`, and `faults` has one text for each failure: `<operation>: <failure message>`.
`otherwise` has the type of the value of the operation: the union of the values of its outputs.
The form with three arguments does not change.

## Step 6: outputs and parameters

| Form | Meaning | The core answers |
| --- | --- | --- |
| `- harmless` or `- harmless: []`, and no definition `harmless` | An output with no value. Its rules read `input` only | `answer('harmless')` |
| `- run: velocity` | An output `run` whose value has the definition `velocity`, of any type. Its rules read the value as `output` | `answer('run', 230)` |
| `- run: { value: velocity, rules: [...] }` | The same, with rules | |
| `parameters: { rise: velocity, push: velocity }` | Named parameters, each with its definition. A rule reads each by its name, and `{rise}` in its failure message | |

The generated types, `Arguments`, the steps (`Then the output is "harmless"` with no table, or a table of one column for one value) and `diff` take each form.

## Step 7: gate 3

Gate 3 does not report `uncovered-rule` for `required`.
Each other rule of a definition still needs a scenario that breaks it.
A scenario that breaks `required` still runs, and passes.

## Change 6: the design (steps 8 to 10)

Please review this part.
I build steps 1 to 7 first, and step 10 only after your review.

### A. Named values

```yaml
values:
  kick_fall:
    description: The fall speed over which a wanderer on a wall can kick
    type: velocity
    value: 100
```

- `type` names a definition.
  The value must keep its rules, or it is `rule-argument`.
- An argument can name a value: `- kicks_from_a_wall: { speed: kick_fall }`, or `- minimum: kick_fall` for one parameter.
  A string argument that is the name of a value is the value.
  To give the string itself, there must be no value of that name: a clash is `manifest-shape`.
- A rule, a condition or a `when` can read a value by its name, as a constant: `output.rise == -kick_speed`.
  A value cannot have the name of a parameter, `input`, `output`, `self` or a function.
- `Arguments.values.kick_fall` is `100`, and each application that names it has `100` as its argument.
- Each value has a URN, `urn:<namespace>:<domain>:value:<name>`.
- `diff` and gate 5 report a change of a value once, with the applications that it reaches.
  Its direction is the direction of each application, as for a bound.

### C. Named conditions

```yaml
conditions:
  can_kick:
    description: A wanderer in the air can kick off the wall beside it
    parameters: { speed: velocity }
    condition: input.wall != 0 && (input.clinging || input.fall_speed > speed)
```

- A rule, a `when` or another condition calls it: `can_kick(kick_fall) && input.pressed`.
- A condition is a bool expression.
  It can read what the caller can read (`input`, `output`, `self`), its parameters and the values.
  A condition that calls itself, directly or through others, is `rule-syntax`.
- The type checker checks each call: the count and the types of the arguments.
- A condition is inlined where it is called: in the generated checks, and before gate 5 and `diff` compare (step 2).
  Thus a condition changes what each rule that calls it accepts, and gate 5 reports it there.

### B. Shared values

```yaml
values:
  quietest:
    description: The quietest sound that a creature hears
    from: urn:echolocation:acoustics:value:clap_base
```

- `from` names a value of another domain by its URN.
  The value has the type and the number of that value.
- `compile`, `verify` and `test` find that domain among the domains of the config.
  A domain that is not there, or a value that it does not have, is `unknown-definition` at `values.<name>.from`.
  A cycle of `from` is `unknown-definition` too.
- `compileManifest` alone, and `diff` of two files, cannot see other domains: `diff` compares the URN of `from`, and a change of the URN is a change of the value.
- The generated `Arguments` holds the resolved number.
- Gate 5 resolves `from` in the tree at the base, with the search by URN of step 2.
  A change of the shared value is reported in each domain that uses it, and the version of that domain decides, as usual.

### D. `when` and `otherwise`

```yaml
operations:
  land:
    description: Decide how the wanderer lands
    input: landing_request
    output:
      - thud: { when: input.fall_speed > hard_fall, rules: [names_the_fall] }
      - soft_landing: otherwise
```

- An output can have `when`: a bool expression over `input`, the values and the conditions.
  It cannot read `output`.
- The last output can be `otherwise`, alone or as `{ when: otherwise, rules: [...] }`.
- In an operation, either each output has `when` and the last one is `otherwise`, or no output has `when`.
  A mix is `manifest-shape`, as an `otherwise` that is not last.
- The guard of an output is its `when`, and the negation of each `when` before it.
  `otherwise` is the negation of each `when`.
  Thus the outputs exclude each other, and they cover each input, by construction.
- **The harness.** After the core answers, the harness checks the guard of the output it chose.
  When the guard is false, the result is a `ContractViolation` with the rule `when` of the operation: "land must answer thud when input.fall_speed > hard_fall".
- **The core types.** No change.
  The core still returns one of the outputs; the harness checks that it is the right one.
- **`diff` and gate 5.** They compare the guard of each output, with its conditions and values inlined (step 2).
  A changed guard is breaking: an input can get another output.
  A new order of the outputs changes guards, so it is breaking, unless the guards stay equal.
- **Gate 3.** Each output still needs a scenario that ends with it (`uncovered-output`).
  The guards need no other scenario: a guard is not a rule that an input breaks.
- **Gherkin.** `Then the output is "thud"` checks the output as today.
  A scenario whose core answers the wrong output fails with the `when` failure.

## Acceptance

- The bug: the reproduction of the spec gives `unknown-definition`, not `internal-error`.
- Gate 5: Echolocation's commits that moved numbers into parameters report no change, and the 0.5.0 upgrade and the move to `contracts/` each compare all 7 domains and report no change.
- The arguments file: a file that imports only `movement.arguments.ts`, and is not in the shell of movement, passes gate 2.
  The same file with `Arguments` from `movement.generated.ts` fails with `outside-shell`.
- Math: `math.near(output.speed, math.hypot(input.x, input.y) * pace)` compiles, and a scenario at 400 px passes with its exact decimal.
- `otherwise`: a typed caller has no branch.
  A test of the harness shows one `InputRejected` and one `ContractViolation`.
- Outputs: Echolocation's movement manifest can be written with no definition that only names a parameter and no echo field, and passes `verify` and `test`.
- Gate 3: Echolocation can delete its scenarios that only break `required`, and passes gate 3.
- Change 6: Echolocation's movement manifest names 100 once, calls `can_kick` in place of 5 copies, and states `land` as `thud` when the fall is hard, `otherwise` `soft_landing`, and passes `verify` and `test`.
- A 0.5.0 project passes each command with no edit: the booking fixture, `self/`, and a copy of Echolocation as it is.

## What was built

### Step 1

As the plan says.
The model already reported `unknown-definition` at the parameter; the check of the uses of the rule read the missing definition after it.

### Step 2

Gate 5 on Echolocation's history from its 0.5.0 upgrade, each commit against its parent:

| Commit | Before: `wider-rule` | Before: nothing to compare | After: `wider-rule` | After: nothing to compare |
| --- | --- | --- | --- | --- |
| `dc70f8f` the 0.5.0 upgrade | 0 | 7 domains | 0 | 0 |
| `9dfcfe8` movement numbers | 36 | 0 | 0 | 0 |
| `e4b2b4e` creature numbers | 33 | 0 | 0 | 0 |
| `f7833eb` action numbers | 25 | 0 | 0 | 0 |
| `593a5cb` echo numbers | 50 | 0 | 2 | 0 |
| `42756fb` control numbers | 23 | 0 | 0 | 0 |
| `a643ec7` cavern numbers | 9 | 0 | 0 | 0 |
| `10d99ff` acoustic numbers | 35 | 0 | 0 | 0 |
| `3dcfdee` the move to `contracts/` | 0 | 7 domains | 0 | 0 |
| The 3 other commits | 0 | 0 | 0 | 0 |
| **Total** | **211** | **14** | **2** | **0** |

Changes from the plan:

- **Arguments in place were not enough: 211 became 10.**
  Eight of the ten were the same rule in another form: `620 * 620` for `384400`, `0.2 * 0.2` for `0.04`, `1 - 0.4` for `0.6`, and `cel.bind(up, …)` for `cel.bind(rise, …)`.
  The normal form now also renames each name of a macro or `cel.bind` by its depth, and folds `+`, `-` and `*` of two numbers with exact decimal arithmetic.
  It does not fold `/` or `%`: an int division of CEL truncates.
- **The two that stay are real.** `follows_the_scale` and `follows_the_progression` changed a chain of `?:` to a map, given as an argument, and read by `input.mode_name`.
  For a mode that is not in the map, the new rule fails where the old one took the last branch.
- **A base manifest that does not compile is `base-missing` too**, not a silent pass.
- **The self manifest and the package are 0.6.0 from this step**, as the new code is in the vocabulary of `self/`.

The sabotages, each caught: no pairing by meaning, no folding, no search of other folders, a base manifest that needs a description, and no `base-missing`.

### Step 3

As the plan says. `compile` writes the generated file first, then the arguments file, so `generate(...)[0]` is still the harness.
Gate 2 sets the arguments file apart from the core files too: the core imports it through the generated file, and it is in the folder of the core in the booking fixture.
The pattern of the files that `compile` owns in `out` is now `*.generated.ts`, `*.arguments.ts` and `*.generated.sql`, for drift and for orphans.

The sabotage, caught: the arguments file as a door to the core.

### Step 4

As the plan says.
A test imports the generated harness of a small manifest and runs each function: `math.near(output.speed, math.hypot(input.x, input.y) * 0.659)` at 240 and 320 passes for the core's own answer and for `263.6`, and fails for `263.61`.

### Step 5

As the plan says, with decision 1: the `kind` of a failed result stays `InputRejected` or `ContractViolation`.
The generated file exports `ValueOf<N>` and `Settled<N>`, the type of the result with `otherwise`.

### Step 6

As the plan says, with decisions 5 to 7.
The generated `Operations` has the definition of the value of each output, `null` for no value, so the harness checks each output against its own definition, and the step `Then the output is` reads a table of one column, `value`, for a value that is not an object.
`diff` reports a new definition of the value of an output as breaking.
The language of `self/` describes each form, and its scenario of each form of the language has them.

Changes from the plan:

- **`eslint --fix` is not a tool for this repository.** It rewrote more of `manifest.ts` than the finding, and the file came back from the last commit.

### Step 7

As the plan says, with decision 4.
Only the standard rule `required` is left out: a rule of the manifest with that name cannot exist, as it is a standard name.
A test deletes each scenario of the booking fixture that breaks `required`, and gate 3 passes.

### Step 8

Values and conditions are put in place when the model parses a rule: the type checker, the generated code, gate 5 and `diff` read plain rules, and need no case of their own.
A value is a literal of the base of its definition, so `100` of an integer definition is an int, and of a number definition a double.

Changes from the plan:

- **`diff` and gate 5 report a change of a value at each rule that reads it, not once.**
  Each of these is a real change of a rule, with the direction of its bound; one line for the value would hide which rule accepts more.
- **A condition is checked where a rule calls it.** It has no type of its own until a rule gives it `input` or `output`; a condition that no rule calls is not checked.

### Step 9

`sharedValues` in `src/shared.ts` reads the manifests of the config, or of the tree at the base for gate 5, and gives the value of a URN.
`compileManifest(text, { shared })` gives it to the model, which puts the number in place as for a local value.
The base of the definition in the other manifest makes the literal an int or a double, and that manifest checks the number against its rules.

Changes from the plan:

- **`diff` of two files reports a value with `from` as `unknown-definition`.**
  It has no other manifest; a comparison of the URN only would say nothing about the number, and could hide a change.
  Gate 5 and `verify` see the whole tree, and compare the numbers.
- **An unknown URN also leaves the name of the value unknown in each rule that reads it.**
  That is a second problem at the rule, with its own path.

### Step 10

The model gives each output of an operation with `when` its guard: its `when`, and the negation of each earlier one.
The checker applies the guard as a rule of the output, by the name `when`, which reads `input` only.
Thus the generated harness, the failure, `diff` and gate 5 need no case of their own: a changed guard is a changed rule of an output, which is breaking.

Changes from the plan:

- **A rule of the manifest cannot have the name `when`.** That name is the guard of an output.
- **An operation with one output cannot have `when` or `otherwise`.** The guard of that output would always be true.
- **A new guard on an operation that had none is compatible.** The answer promises more, as a new rule of an output does.

### Step 11

`diff` and gate 5 now read a chain of `&&`, or of `||`, as its terms in any order.
The `&&` and the `||` of CEL are commutative, so `a && b` and `b && a` are one rule.
Without this, a guard of step 10 that states a rule of 0.5 in another order would be a removed rule.

The acceptance checks, on a copy of Echolocation at `2eec345`:

| Check | Result |
| --- | --- |
| Gate 5 over the 12 commits `dc70f8f` to `2eec345` | 2 `wider-rule`, not 211; 0 domains with nothing to compare, not 14. The 2 are real changes of maps in `593a5cb`. |
| The same commits, with 0.6.0 | Each commit also has `drift`: its generated files are the ones of 0.5.0. One `compile` makes them current. |
| Echolocation as it is, after one `compile` | `verify` passes the 5 gates in the 7 domains, `test` passes, `tsc` passes. |
| The movement manifest with values, conditions and guards | `kick_fall` holds 100 one time, `has_footing()` and `can_kick()` replace 5 copies, and `land` answers `thud` when the fall is loud and `soft_landing` otherwise. `verify`, `test`, `tsc` and 350 tests pass. |

Gate 5 reports 3 removed rules for that movement manifest, and a person must give a new version: 0.2.0 passes.

- `flap` and `no_take_off`: each guard is equal to its old rule, but only by the negation of an earlier guard.
  Gate 5 compares the form of a rule, and cannot prove that.
- `soft_landing`: the old rule `lands_softly` is now a guard and `keeps_the_fall`, which is a real change of form.

The acceptance item "a 0.5.0 project passes each command with no edit" holds after one `compile`, as for each version of the generated files.

## The rework after review

After steps 1 to 11, the review of the design removed a part of it.
The question was: which numbers belong in a contract?
A number belongs in the manifest only when it is a promise: when a caller or a scenario breaks if it changes.
A tuning value, for example the speed of a jump, belongs in the core.

### Rework 1: no `Arguments`, no values, no `from`

`Arguments` gave each number of the manifest to the core, so tuning values went into the contract, and each change of one was a change of the contract.
The arguments file of step 3, the values of step 8 and `from` of step 9 served that path, and are gone.
The core keeps its numbers, and the harness checks each answer against the rules.
`compile` removes an old `<domain>.arguments.ts` as an orphan.

### Rework 2: rules use rules

A separate section of conditions is not necessary: a rule or a `when` can use a rule by its name, with an argument for each parameter.
The compiler puts the rule in place, as it did for a condition.
A rule that is only in other rules needs no `failure_message`.
A rule of a definition can use a standard rule.
A rule cannot use itself, cannot have the name of a function of the rule language, and gives `deprecated-use` when it uses a deprecated rule.
The arguments of a use in a rule are not checked against the rules of the definition of the parameter; the type checker checks their types.

### Rework 3: `choose()`

The generated file gives `choose(operation, input)` for each operation whose outputs have `when`.
It gives the name of the first output whose `when` is true, so that the core does not write the guards again.
TypeScript gives an error for a `switch` on it that does not have a case for each output.
When a core uses `choose()`, the check of the guard by the harness cannot fail, and only the scenarios test the guards.

### Rework 4: the acceptance checks again

On a copy of Echolocation at `2eec345`:

| Check | Result |
| --- | --- |
| Gate 5 over the 12 commits `dc70f8f` to `2eec345` | 2 `wider-rule`, not 211, and 0 domains with nothing to compare, not 14. Each commit also has `drift`, as its generated files are the files of 0.5.0. |
| The upgrade to 0.6.0 | Each domain gets a file of its own numbers in the core, `src/core/<domain>.numbers.ts`, with the values of its `Arguments` of 0.5.0. 26 files change an import. Then `verify` passes the 5 gates in the 7 domains, and `test`, `tsc` and 351 tests pass. |
| The movement manifest with rules that rules use, `when` and `choose()` | 100 is in one rule, `can_kick`. `take_off`, `grip_wall` and `land` have guards, and the core switches on `choose()`. `verify`, `test`, `tsc` and 351 tests pass, with the version 0.2.0. |

Gate 5 reports 3 removed rules for the new movement manifest, as before: `flaps_once_in_the_air`, `starts_nothing` and `lands_softly`.
The guards of `grip_wall` compare equal to its old rules.

### Rework 5: the self contract in five domains

urn-forge's own contract was one manifest, `urn:urn-forge:toolchain`, of about 2,500 lines.
It is now five domains, one for each capability of urn-forge, each in its folder of `self/` with its manifest, core, features and generated file:

| Domain | Capability |
| --- | --- |
| `contract_language` | What a manifest can say |
| `contract_evolution` | What a change of a manifest does to its callers |
| `verification` | The gates of `verify` |
| `enforcement` | What the generated harness gives a caller |
| `reporting` | What the commands tell a person or an agent |

A domain cannot read a definition of another domain, so each one declares the terms that it shares.
`tests/self.test.ts` keeps each copy equal, and the `shared.feature` of each domain breaks each rule of its shared terms.
Each list of the vocabulary is in the domain that owns it.
`src/self.ts` sends each decision to the harness of its domain.
Each domain starts at 0.6.0; gate 5 gives `base-missing` one time for each new domain.

## Release notes for 0.6.0

0.6.0 has breaking changes.
To upgrade, see the end of these notes.

Fixes:

- A parameter that is not a definition is `unknown-definition` at the parameter, and no longer stops `compile`.

Gate 5 and `diff`:

- They compare the meaning of a rule: its arguments and the rules that it uses in place, numbers in one form, and `&&` and `||` in any order.
- They find the base manifest of a domain by its URN, in each folder of the tree.
- A domain with no base is the warning `base-missing`.

The generated file:

- **Breaking:** it has no `Arguments`, and the core keeps its own numbers.
- `choose(operation, input)` gives the output that the `when` of the outputs select.
- `runOperation(core, op, input, { otherwise })` gives a value in each case, and the faults as text.

The rule language:

- `math.sqrt`, `pow`, `exp`, `sin`, `cos`, `hypot`, and `math.near` for a comparison of two doubles.
- A rule or a `when` can use a rule by its name: `can_kick(100.0)`.

The manifest:

- An output can have no value (`- stay`), or one value of a definition of any type (`- run: velocity`).
- An output can have `when:`, and the last one `otherwise`: the harness checks that the core gives the correct output.
- The parameters of a rule can be a map of names to definitions.
- A rule that is only in other rules needs no `failure_message`.
- A rule cannot have the name `when` or the name of a function of the rule language.

Gate 3 does not ask for a scenario that only breaks `required`.

To upgrade from 0.5.0:

1. Run `urn-forge compile`: it writes the new generated file, and removes an old arguments file.
2. Each file that imports `Arguments` from a generated file must get the numbers from the core.
   The smallest change is a file in the core with the `Arguments` of 0.5.0 as a constant, and the same import from that file.
3. Then, where a rule states a tuning value, you can write a property in its place, and keep the value in the core only.

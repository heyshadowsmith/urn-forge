# urn-forge: the reference for coding agents

This file is the reference of the installed version of urn-forge.
Read it from `node_modules/urn-forge/AGENTS.md`.
It is complete: each key of the manifest, each standard rule, each function of the rule language, each step and each code is on this page.
A test of urn-forge fails when one is missing.

## The loop

1. Edit `<domain>.manifest.yaml`: the contract of the domain.
It holds the definitions, the rules and the operations.
2. Run `npx urn-forge compile`.
It writes the generated files.
If the manifest has an error, it writes nothing.
3. Write the core (`src/core.ts`): one function for each operation, `export const core = { … } satisfies DomainCore`.
The generated types tell you what to write.
4. Write scenarios (`features/*.feature`) with the steps below: one for each operation, each output, and each rule of a definition.
   The rule `required` needs no scenario.
5. Run `npx urn-forge verify`, then `npx urn-forge test`.
`verify` proves that the scenarios cover the contract.
`test` starts the scenarios with the core.
Repeat until both pass.

Use `--format json` on `compile`, `verify`, `test` and `diff` to get one JSON object: `{ ok, problems: [{ code, severity, file, line, path, message, fix }], … }`.
Act on the `code` and the `fix`.

## Do not

- Edit a file in the generated folder (`*.generated.ts`).
Gate 4 fails.
Change the manifest, and run `compile`.
- Add `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`.
Gate 2 fails.
Correct the type error.
- Call a function of the core directly from the shell (`core.x(…)`, `const { x } = core`).
Gate 2 fails.
Call `runOperation(core, 'x', input)`.
- Import the core or its generated file in a file that is not in the shell of the domain.
Gate 2 fails with `outside-shell`.
Add the file, or its folder, to `shell` of the domain in the config, which a person reviews.
- Remove or weaken a rule, an output or a scenario to make a check pass.
Gate 5 (`verify --base <ref>`) fails.
Correct the core or the scenario.
A weaker contract needs a new `version`, which a person decides: stop and ask.
- Put business logic in the manifest.
The manifest states what is true of a value or an answer.
The core decides; the shell stores, sends and calls.

## The manifest

One YAML file with four sections.
Only `manifest` is required.
A name is lowercase snake_case, `^[a-z][a-z0-9_]{0,62}$`.
Each definition, rule and operation has a `description`. `deprecated: true` marks a definition, a rule or an operation; a live use of it gives the warning `deprecated-use`.

```yaml
manifest:
  namespace: acme            # required; a URN namespace: lowercase letters, digits and hyphens
  domain: bookings           # required
  description: The bookings of a restaurant  # required; what the domain is for, in the generated file too
  version: 0.1.0             # required; semver, read by diff and gate 5
  compatibility:             # optional
    callers: ignore-unknown  # callers ignore a property or an output they do not know

definitions:
  party_size:
    description: The number of guests
    type: integer            # string, number, integer, boolean, object, array, or another definition
    rules:
      - minimum: 1
      - maximum: 12
  booking:
    description: A booking of a table
    type: object
    properties: [reference, party_size, note]   # names of definitions
    identifier: reference                       # a required property with one value
    rules:
      - required: [reference, party_size]       # a property not listed is optional
  tables:
    description: The tables of a booking
    type: array
    items: table_number                         # the definition of each item
    rules:
      - uniqueItems

rules:
  ends_after_start:
    description: The end is after the start
    rule: timestamp(self.ends_at) > timestamp(self.starts_at)
    failure_message: Must end after it starts
  at_most_party:
    description: At most the size of the party
    parameters: [limit]                         # names of definitions: the type of each parameter
    rule: self <= limit
    failure_message: Must be at most {limit}
  rises_at:
    description: A jump rises at its speed
    parameters: { rise: velocity }              # or a map: the name of each parameter, and its definition
    rule: output == -rise
    failure_message: A jump must rise at {rise}

operations:
  seat_booking:
    description: Seat the party of a booking
    input: seat_request                         # an object definition
    output:                                     # the answers: one or more objects
      - booking: [was_confirmed, is_seated]     # with the rules true of this answer
      - invalid_state: [was_not_confirmed]
    rules: [keeps_the_reference]                # true of each answer
  take_off:
    description: Decide if a press starts a jump
    input: take_off_request
    output:
      - jump: { value: velocity, rules: [{ rises_at: { rise: 700 } }] }   # one value of any definition
      - stay                                    # no value: the core answers answer('stay')
```

An output is one of these:

- `- booking`, or `- booking: [rules]`: a value of the object `booking`.
  With no definition of that name, it is an output with no value, and its rules read `input` only.
- `- run: velocity`, or `- run: { value: velocity, rules: [rules] }`: one value of the definition `velocity`, of any type.
  Its rules read the value as `output`.

An output can have a guard, `when`, which tells the harness which output the core must answer:

```yaml
    output:
      - splat: { when: input.fall_speed > 2.0 * hard_fall }
      - thud: { when: input.fall_speed > hard_fall, rules: [names_the_fall] }
      - soft_landing: otherwise
```

- `when` is a condition on `input`, the values and the conditions.
  It cannot read `output`.
- The core must answer the first output whose `when` is true, and `otherwise` when no `when` is true.
- If the core answers another output, the result is a `ContractViolation` with the rule `when`.
- Either each output has `when` and the last one is `otherwise`, or no output has `when`.
  A mix is `manifest-shape`.
- `otherwise` can also have rules: `- soft_landing: { when: otherwise, rules: [...] }`.
- For `diff` and gate 5, a changed `when` or a new order of the outputs is a breaking change.
- A rule cannot have the name `when`.

| Section | Keys |
| --- | --- |
| `manifest` | `namespace`, `domain`, `version`, `compatibility` |
| `definitions.<name>` | `description`, `type`, `properties`, `items`, `values`, `keys`, `variants`, `tag`, `identifier`, `rules`, `deprecated` |
| `rules.<name>` | `description`, `parameters`, `rule`, `failure_message`, `deprecated` |
| `operations.<name>` | `description`, `input`, `output`, `rules`, `deprecated` |

A rule's `description` says what it checks and why, for a reader of the manifest.
Its `failure_message` is what a failure says when it breaks; `{parameter}` puts in an argument.

- `properties` and `identifier` are only for `type: object`; `properties` is required there.
A property is the name of its definition, or a name with its own definition: `- address: street_address`. `items` is only for `type: array`, and required there. `values` is only for `type: map`, and required there; `keys`, a `string` definition, gives the rules of each key. `variants` is only for `type: union`, and required there: a list of definitions of different JSON types, or, with `tag`, each value of the tag to its object variant (`variants: { circle: circle }`, `tag: kind`).
A value with another tag breaks `variant`.
Each variant needs a scenario (`uncovered-variant`).
- `type: <definition>` gives the structure and the rules of that definition, plus its own rules.
- Apply a rule with no parameter by name (`- uniqueItems`), with one parameter as `- minimum: 1`, with more as `- between: { low: 1, high: 9 }`.
- A rule of a definition reads `self`.
A rule of an output reads `input` and `output`.
A rule of an operation reads `input`, and `output` when the operation has one output.
- There is no key for errors, events, callers or stored records.
A refusal is an output.
A stored record, the caller and the time are properties of the input.
An event is a property of an output.
- There is no date or decimal type.
A date is a `string` with `format: date`; a time is a `string` with `format: date-time`; money is an `integer` of cents.

The JSON Schema of the manifest is `node_modules/urn-forge/manifest.schema.json`.
It checks the keys and the shape of each value before `compile`; `compile` also checks the names between the parts, the rules and their arguments.

## Values and conditions

A value of the design that some rules share has a name in `values`.
A condition that some rules share has a name in `conditions`.

```yaml
values:
  kick_fall:
    description: The fall speed over which a wanderer on a wall can kick
    type: fall_speed          # a definition: the value must keep its rules
    value: 100

conditions:
  can_kick:
    description: A wanderer beside a wall kicks when it clings or falls fast
    parameters: { speed: velocity }
    condition: input.wall != 0 && (input.clinging || input.fall_speed > speed)
```

- An argument can name a value: `- minimum: kick_fall`, or `- kicks: { speed: kick_fall }`.
- A rule or a condition can read a value by its name, and use a condition: `can_kick(kick_fall) && input.pressed`.
- A condition can use another condition, but not itself.
- `Arguments.values` of the arguments file has each value.
- A value cannot have the name of a parameter, `input`, `output` or `self`.

A value can come from another domain of the config.
Give `from` with the URN of that value, and no `type` and no `value`:

```yaml
values:
  clap:
    description: The speed of a clap
    from: urn:demo:sound:value:clap_base
```

- The value has the number and the definition that the manifest of its domain gives.
- The manifest of that domain checks the value against its definition.
- A value with `from` can name a value that also has `from`, but not itself.
- An unknown URN is `unknown-definition` at `from`.
- `diff` of two files has no other manifest, thus a value with `from` is `unknown-definition` there.
  Gate 5 finds the other manifests in the tree at the base.

`diff` and gate 5 compare each rule with its values and conditions in place.
Thus a number that moves into a value is no change, and a new value is a change of each rule that reads it.

## The standard rules

| Rule | For | Argument |
| --- | --- | --- |
| `enum` | `string` | A list of strings |
| `const` | `string` | A string |
| `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum` | `integer`, `number` | A number |
| `multipleOf` | `integer` | An integer of 1 or more |
| `minLength`, `maxLength` | `string` | An integer of 0 or more (code points) |
| `pattern` | `string` | A regular expression; it matches part of the text, so anchor it with `^…$` |
| `format` | `string` | `date` or `date-time` |
| `minItems`, `maxItems` | `array` | An integer of 0 or more |
| `uniqueItems` | `array` | none |
| `required` | `object` | A list of property names |

The structure of a value gives two more rule names in a failure: `type` (a value of the wrong type) and `properties` (a property that the object does not have).

## The rule language

CEL and its standard extensions, for the types of a manifest.
Each rule must give a `bool`.

- **Names:** `self`, `input`, `output`, the parameters of the rule, the variables of a macro, and `cel.bind(name, value, rule)`.
- **Literals:** `5000`, `-1`, `0x1F`, `0.5`, `'text'`, `"text"`, `r'^[0-9]{4}$'`, `'''text'''`, `true`, `false`, `['a', 'b']`, `[]`.
- **Operators**, lowest precedence first: `c ? a : b`; `||`; `&&`; `==` `!=` `<` `<=` `>` `>=` `in`; `+` `-`; `*` `/` `%`; `!` and unary `-`; `a.b` and `l[i]`.
- **Conversions:** `int()`, `double()`, `string()`, `bool()`, `timestamp()`, `duration()`.
A property that can be absent: `has(a.b)`.
- **Strings:** `size`, `matches`, `startsWith`, `endsWith`, `contains`, `charAt`, `indexOf`, `lastIndexOf`, `substring`, `split`, `join`, `lowerAscii`, `upperAscii`.
A position counts characters, from 0.
- **Numbers:** `math.greatest`, `math.least`, `math.abs`, `math.sign`, `math.ceil`, `math.floor`, `math.trunc`, `math.isNaN`, `math.isInf`, `math.isFinite`, `math.sqrt`, `math.pow`, `math.exp`, `math.sin`, `math.cos`, `math.hypot`, `math.near`.
  Each takes doubles: write `2.0`, not `2`.
  Compare a calculated double with `math.near(a, b)`, not `==`.
- **Times:** `getFullYear`, `getMonth` (from 0), `getDate` (from 1), `getDayOfMonth`, `getDayOfWeek`, `getDayOfYear`, `getHours`, `getMinutes`, `getSeconds`, `getMilliseconds`, each with an optional time zone: `timestamp(self.starts_at).getHours('Europe/Paris')`.
A timestamp keeps milliseconds.
- **Lists:** `all`, `exists`, `exists_one`, `map`, `filter`, `sum`, `flatten`, and the two-variable `all(i, x, p)`, `exists(i, x, p)`, `existsOne(i, x, p)`, `transformList(i, x, [p,] e)`, where `i` is the position.
A count: `size(l.filter(x, p))`.
- **Errors:** a value that a form cannot take breaks the rule: `int('1x')`, an index out of the list, a division by 0, an int larger than 2^53 − 1. `&&`, `||`, `all` and `exists` ignore an error when the other side decides the result, as in CEL.
- **Optional properties:** read one only after a guard: `has(self.deposit) && self.deposit > 0`, or `!has(self.deposit) || self.deposit > 0`.
- **Maps:** `m[k]` (a key that is not there breaks the rule), `k in m`, `size(m)`, and `all`, `exists` and `exists_one` over the keys.
- **Unions:** read the tag of a union with a tag at any time.
Read another property only after a test of the tag: `self.shape.kind != 'circle' || self.shape.radius > 0`.
- **Not in the language:** bytes, unsigned ints, `null`, optional values, `type()`, `dyn()`, and lists of items of more than one type.
Also these forms of CEL, which a rule is unlikely to need: `format`, `strings.quote`, `trim`, `replace`, `reverse`, `sort`, `sortBy`, `distinct`, `slice`, `lists.range`, `math.round` and the `math.bit` functions.

## The generated file

`compile` writes two files in `<out>` (default `src/generated`): `<domain>.generated.ts`, the harness, and `<domain>.arguments.ts`, the arguments of the rules.
The core and the shell import the harness for `runOperation`.
A file that only reads a value of the contract imports the arguments file: gate 2 does not count it as a shell file.

| Export | What it is |
| --- | --- |
| `<Name>` | The TypeScript type of each definition |
| `check(definition, value)` | `{ ok: true, domain, value }` or `{ ok: false, domain, failures }` |
| `answer(output, value)` | What a function of the core returns |
| `DomainCore` | The type of the core: one function for each operation |
| `runOperation(core, operation, input)` | Checks the input, runs the core, checks the answer. Gives `{ ok: true, domain, operation, output, value }`, or `{ ok: false, domain, operation, kind: 'InputRejected' \| 'ContractViolation', failures }` |
| `runOperation(core, operation, input, { otherwise })` | The same checks, but it does not give a failed result: `{ value, output, faults }`. On a failure, `value` is `otherwise`, `output` is `undefined`, and `faults` has one text for each failure: `<operation>: <failure message>`. A caller needs no branch of its own |
| `DOMAIN` | The URN of the domain, such as `urn:acme:bookings` |
| `Definitions`, `Operations` | Each part with its URN, for the steps |
| `Arguments` | In the arguments file, and exported again by the harness. The argument of each parameter of each rule, by place: `Arguments.definitions.<definition>.<rule>`, `Arguments.outputs.<operation>.<output>.<rule>`, `Arguments.operations.<operation>.<rule>` |

Each part has a URN: `urn:<namespace>:<domain>:<definition|rule|operation>:<name>`, such as `urn:acme:bookings:definition:party_size`. `diff`, gate 5 and the JSON output name parts by URN.
The manifest and the scenarios use short names.

When the code needs a value of the contract, for example a bound or a rate, read it from `Arguments` of the arguments file: `Arguments.definitions.party_size.maximum.bound`.
Do not write the value again in the core.
For a value of an operation, give the rule a parameter, and apply it with the value: `- quote: [{ costs_at_most: 500 }]`.

A failure is `{ definition, rule, path, failure_message }`, such as `{ definition: 'party_size', rule: 'minimum', path: 'party_size', failure_message: 'Must be at least 1' }`. `InputRejected` is the caller's fault. `ContractViolation` is a bug in the core.


## The steps

| Step | What it does |
| --- | --- |
| `When I run "<operation>" with:` | Runs the operation through the harness with the table as input |
| `When I check a "<definition>" with:` | Checks the table as a value of the definition (also `an`) |
| `Then the output is "<object>"` | The operation answered this output |
| `Then the output is "<object>":` | The same, and the answer has the values of the table. For one value that is not an object, the table has one column, `value`, and one row |
| `Then the input is rejected by "<rule>" of "<definition>"` | The harness rejected the input with this rule |
| `Then the value is rejected by "<rule>" of "<definition>"` | The check rejected the value with this rule |
| `Then the value is accepted` | The check accepted the value |

A table has a header row of properties and one row of values. `contact.email` is a property of an embedded object.
An empty cell gives no value; `""` is the empty string.
A list is `[Ada, Grace]` or JSON; an object is JSON. `<definition>` is the definition that applies the rule: `minLength` of `person`, the item of `people`.
To break a rule of an output, check a value directly with `When I check a`.

## The config

`urn-forge.config.ts` exports `defineConfig({ … })` from `urn-forge/config`.
Paths are relative to the file.
A gap in the scenarios is always an error: there is no option for it.

| Option | Default | Value |
| --- | --- | --- |
| `tsconfig` | `tsconfig.json` | The tsconfig of gate 1, for each domain |
| `domains` | necessary | The domains of the project, each with the options below |

| Option of a domain | Default | Value |
| --- | --- | --- |
| `manifest` | the one `*.manifest.yaml` of the folder of the config | The manifest, which is `<domain>.manifest.yaml` for the domain of its header |
| `out` | `src/generated` | The folder of the generated files |
| `core` | `src/core.ts` | The core |
| `features` | `features` | The folder of the `.feature` files |
| `shell` | necessary | The files and the folders that can import the core and its generated file. `[]` when no file uses the core |

`verify` needs the config, as gate 2 checks the shell of each domain.
`compile` and `test` run with no config, with one domain at the default paths.

Gate 2 checks each file of the shell, also a file that the tsconfig does not include.
A file of the tsconfig that imports the core or the generated file, and is not in the shell, fails with `outside-shell`.
An import through a file that exports the core again is an import of the core.
A file that imports only a file that the core imports, for example a file of constants, is not a shell file.
Thus each file that can use the core is in the config, and a change of the shell is a change of the config.

With several domains, `compile`, `verify` and `test` handle each one in one run, and start each with its URN.
Each domain has its own `features` folder.
`test` starts the scenarios of a domain with its core, and its steps do not match in another domain.
Two domains with one manifest, one `out`, one `features` or one URN fail with `config-invalid`.

## The commands

| Command | What it does |
| --- | --- |
| `urn-forge init [--namespace <n>] [--domain <n>] [--format json]` | Writes a starter project that passes `verify`, with `AGENTS.md` and a Claude Code skill for coding agents |
| `urn-forge compile [--config <file>] [--manifest <file>] [--out <dir>] [--format json]` | Writes the generated files |
| `urn-forge verify [--config <file>] [--manifest <file>] [--out <dir>] [--core <file>] [--features <path>] [--tsconfig <file>] [--base <ref>] [--format json]` | Compiles in memory and runs the gates; writes no file of the project (gate 1 keeps a cache in `node_modules/.cache/urn-forge/`) |
| `urn-forge test [--config <file>] [--manifest <file>] [--out <dir>] [--core <file>] [--features <path>] [--name <pattern>] [--format json]` | Starts the scenarios of each domain with its core and the steps of urn-forge. It writes no file of the project. The generated file must be current. `--name` starts only the scenarios whose name matches the regular expression |
| `urn-forge diff <old> <new> [--report] [--format json]` | Classifies the changes between two manifests as breaking or compatible |

Each command takes only the options of its line: an option of another command is `usage`, with exit 2, such as `compile --base main`.

Exit codes: `0` pass (also with warnings), `1` failure, `2` wrong command line, `3` urn-forge itself failed (`internal-error`, `internal-contract`): report it, and do not change the project for it.

| Gate | It fails when |
| --- | --- |
| 1. completeness | `tsc` fails over the core, or no export `satisfies DomainCore` |
| 2. boundary | A file that imports the core is not in the declared shell, a shell path checks no file, a shell file calls the core without `runOperation`, or a file of the core or of the shell suppresses a type check |
| 3. gherkin | A step names an unknown part, an operation, an output, a variant or a rule has no scenario, or the features path does not exist |
| 4. drift | A generated file is not what `compile` writes now |
| 5. contract | Only with `--base <ref>`: the ref cannot be read, or a rule, an output or a scenario of the ref is gone, or a rule accepts more, and the version does not allow it. A domain with no manifest at the ref is a warning |

`diff` allows a breaking change in `0.x`, in a pre-release, or across a new major version.
Gate 5 allows a weaker contract only when the version also changes: to another `0.x` version, a pre-release, or a new major version.
Then each change is a warning.
A scenario is known by its name: a renamed scenario counts as removed.

A use of a rule is known by its meaning: its rule with each argument in place.
Thus a number that moves into a parameter, or a rule with a new name, is no change.
Gate 5 finds the manifest at the ref by its URN, in each folder of the repository.

## The codes

Each problem has one of these codes.
The fix is the same as the `fix` of `--format json`.

| Code | Meaning | Severity | Commands | Fix |
| --- | --- | --- | --- | --- |
| `usage` | The command line is wrong | error | init, compile, verify, test, diff | Run urn-forge --help, and call the command with the arguments and options that it shows. |
| `config-unreadable` | The config file that `--config` names does not exist, or cannot be read | error | compile, verify, test | Give --config the path of a config file that exists, or remove --config to use urn-forge.config.ts. |
| `config-invalid` | The config does not load, or an option is unknown or of the wrong type | error | compile, verify, test | Correct the config at the error that the message names: it must load, and use only the options of defineConfig, with their types. |
| `manifest-unreadable` | The manifest file does not exist, or cannot be read, or the folder has no `*.manifest.yaml` or more than one | error | compile, verify, test, diff | Give the path of a manifest file that exists: to --manifest, or manifest in the config, for compile and verify; as an argument of diff. |
| `manifest-name` | The name of the manifest file is not `<domain>.manifest.yaml`, with the domain of its header | error | compile, verify, test | Rename the manifest file to the name that the message gives, and its path in the config, or correct the domain of its header. |
| `init-conflict` | init writes no file: a file of the starter is there already, or a folder of the starter is a file | error | init | Run init in a folder with none of the files that the message lists, or move them away first. |
| `package-json-invalid` | init writes no file: package.json is not valid JSON, or is not a JSON object | error | init | Correct package.json to a JSON object, as the message says, or remove it to let init write one. |
| `yaml-syntax` | The file is not valid YAML, or a map has one key two times | error | compile, verify, test, diff | Correct the YAML at the line that the problem gives. |
| `manifest-shape` | A key that is not allowed, a key that is not there, or a value of the wrong shape | error | compile, verify, test, diff | Use only the keys that the message lists, with values of the type that it names; the definition manifest in self/toolchain.manifest.yaml of the package states each key. |
| `unknown-definition` | A name that the manifest does not have | error | compile, verify, test, diff | Add the definition to definitions:, or correct the name to one that is in definitions:. |
| `type-cycle` | A chain of `type` names goes back to its start | error | compile, verify, test, diff | Give one definition of the cycle a base type (string, number, integer, boolean, object, array, map or union) in place of the name of another definition. |
| `duplicate-property` | A list names a property or an output two times | error | compile, verify, test, diff | Remove the second copy of the name from properties:. |
| `unknown-property` | A name that the manifest does not have | error | compile, verify, test, diff | Add the name to properties: of the object, or remove it from the rule. |
| `not-an-object` | The input or an output is not an object | error | compile, verify, test, diff | Make the input or the output of the operation a definition of type: object. |
| `duplicate-output` | A list names a property or an output two times | error | compile, verify, test, diff | Remove the second copy of the object from output:. |
| `invalid-identifier` | The identifier is not a required property with one value | error | compile, verify, test, diff | Make the identifier a property of the object, list it in the required rule of the object, and give it one value: not an object or a list. |
| `deprecated-use` | A live part uses a deprecated part | warning | compile, verify, test | Use a definition or a rule that is not deprecated, or remove deprecated: true if it is still the right one. |
| `standard-name` | A rule of the manifest has the name of a standard rule | error | compile, verify, test, diff | Give the rule of the manifest a name that is not the name of a standard rule. |
| `unknown-rule` | A name that the manifest does not have | error | compile, verify, test, diff | Add the rule to rules:, or correct the name to a rule of the manifest or a standard rule. |
| `rule-argument` | An argument does not agree with the parameters of the rule | error | compile, verify, test, diff | Give the rule an argument that its parameters accept, or no argument when the rule has no parameters. |
| `rule-syntax` | The rule does not parse, or uses a form that is not in the rule language | error | compile, verify, test, diff | Write the rule in the rule language of urn-forge: the names, operators, functions and macros of the reference. |
| `rule-type` | A type in the rule is wrong, the rule does not give a `bool`, or `has()` reads a required property | error | compile, verify, test, diff | Change the rule so that each part has the type that the message names, and the rule gives a bool. |
| `rule-guard` | The rule reads an optional property without `has()` | error | compile, verify, test, diff | Read an optional property only after has(): has(self.x) && self.x > 0, or !has(self.x) \|\| self.x > 0. |
| `rule-scope` | The rule reads a name that is not available where you apply the rule, such as `output` in a rule of a definition | error | compile, verify, test, diff | Use only the names that the message lists: self, input, output, the parameters of the rule, and the variable of a macro. |
| `invalid-message` | A message names `{x}`, but `x` is not a parameter | error | compile, verify, test, diff | Use in {braces} only the names of the parameters of the rule. |
| `tsconfig-unreadable` | Gate 1 or gate 2: the tsconfig does not exist, or does not parse | error | verify | Give --tsconfig, or tsconfig in the config, the path of a tsconfig that TypeScript can read. |
| `core-not-found` | Gate 1, or test: the file of the core does not exist | error | verify, test | Create the core file, or give --core, or core in the config, its path. |
| `type-error` | Gate 1: `tsc` finds a type error in the core, with the tsconfig of the project | error | verify | Correct the type error at the line that the problem gives; do not suppress it. |
| `core-not-satisfying` | Gate 1: no export of the core `satisfies DomainCore` | error | verify | Export the core as export const core = { … } satisfies DomainCore, with one function for each operation. |
| `direct-call` | Gate 2: a file of the shell calls a function of the core directly, without `runOperation` | error | verify | Call the core through runOperation(core, operation, input), which checks the input and the answer. |
| `suppressed-check` | Gate 2: a file of the core, or of the shell, has `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck` | error | verify | Remove the @ts- comment and correct the type error that it hides. |
| `outside-shell` | Gate 2: a file of the tsconfig imports the core or the generated file, directly or through a file that exports it again, and is not in the shell of the domain | error | verify | Add the file, or its folder, to shell of the domain in the config, so that gate 2 checks it, or remove the import. |
| `missing-input` | Gate 2, gate 3 or test: a shell path does not exist or has no TypeScript file, or the features path does not exist or is a file that is not a `.feature` file, so the command would check nothing of it | error | verify, test | Correct the path in shell or features of the config, or in --features, to a file or a folder that exists and has what the gate reads. |
| `feature-syntax` | Gate 3, or test: a `.feature` file does not parse | error | verify, test | Correct the Gherkin of the feature file at the line that the message gives. |
| `unknown-name` | Gate 3: a step names a part that the manifest does not have | error | verify | Use in the step the name of an operation, a definition, an output or a rule of the manifest, as the message says. |
| `uncovered-operation` | Gate 3: no scenario runs an operation | error | verify | Add a scenario with When I run "<operation>" with:. |
| `uncovered-output` | Gate 3: no scenario of an operation ends with one of its outputs | error | verify | Add a scenario of the operation that ends with Then the output is "<output>". |
| `uncovered-variant` | Gate 3: no scenario reaches a variant of a union | error | verify | Add a scenario whose table has a value of the variant: for a union with a tag, a value with that value of the tag. |
| `uncovered-rule` | Gate 3: no scenario breaks a rule of a definition | error | verify | Add a scenario that breaks the rule and ends with Then the input is rejected by "<rule>" of "<definition>", or Then the value is rejected by "<rule>" of "<definition>". |
| `drift` | Gate 4, or test: a generated file is not what `compile` writes now, or it is missing, or `compile` no longer writes it | error | verify, test | Run urn-forge compile, and do not edit a generated file by hand. |
| `base-unreadable` | Gate 5: the folder is not in a git repository, the ref is not a commit, or git cannot read the contract at the ref | error | verify | Fetch the base ref (git fetch origin <branch>, with enough depth), or give --base a ref that exists. |
| `base-missing` | Gate 5: no manifest at the ref has the URN of the domain, or the manifest there does not compile, so gate 5 compares nothing | warning | verify | Give --base a ref that has the manifest of the domain, or do nothing for a new domain. |
| `removed-rule` | Gate 5: a rule of the base is gone | by-version | verify | Put the rule back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version. |
| `wider-rule` | Gate 5: a rule accepts more than at the base | by-version | verify | Put the argument or the text of the rule back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version. |
| `removed-output` | Gate 5: an output of the base is gone | by-version | verify | Put the output back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version. |
| `removed-scenario` | Gate 5: a scenario of the base is gone | by-version | verify | Put the scenario back; if the change is on purpose, stop and ask a person, because only a person decides a new manifest.version. |
| `scenario-failed` | test: a step of a scenario failed: the operation gave another output or value, or a check accepted or rejected another value | error | test | Correct the core when the scenario states the contract, or else correct the scenario, and do not remove the scenario. |
| `contract-violation` | test: in a scenario, an answer of the core broke a rule of the contract: `runOperation` gave `ContractViolation` | error | test | Correct the core so that its answer keeps the rule that the message names, and do not weaken the rule. |
| `core-threw` | test: in a scenario, the core threw an error in place of an answer | error | test | Give each refusal as an output of the operation, correct the error that the message names, and do not throw from the core. |
| `core-load-failed` | test: the core or the generated file threw an error when it loaded, or no export of the core has a function for each operation | error | test | Correct the error that the message names, so that the core and the generated file load, and export the core with a function for each operation. |
| `undefined-step` | test: a step is not one of the steps of urn-forge | error | test | Write the step with one of the step texts of urn-forge, as AGENTS.md lists them, or remove it. |
| `no-scenarios` | test: the features of a domain have no scenario, or `--name` matches none | error | test | Add a scenario to the features of the domain, or give --name a pattern that matches the name of a scenario. |
| `io-error` | A file or a folder cannot be read or written: it does not exist, it is not a folder, or the permissions refuse it | error | init, compile, verify, test, diff | Correct the path or the permissions that the message names, and run the command again. |
| `internal-error` | urn-forge failed in a way that it does not expect, which is a bug of urn-forge | error | init, compile, verify, test, diff | Report it in an issue of urn-forge, with the message; run the command again with URN_FORGE_DEBUG=1 to add the stack. |
| `internal-contract` | urn-forge broke its own contract: an answer of urn-forge does not keep a rule of `self/toolchain.manifest.yaml`, which is a bug of urn-forge | error | init, compile, verify, test, diff | Report it in an issue of urn-forge, with the message: urn-forge broke its own contract, and your project did not cause it. |

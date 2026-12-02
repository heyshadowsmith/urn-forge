# The manifest

This page is for you.
The agent reads the same facts, in a shorter form, in `node_modules/urn-forge/AGENTS.md`.

The manifest is one YAML file for each domain, named for its domain: `<domain>.manifest.yaml`.
It has four top-level sections.
Only `manifest` is required.
If a key is not on this page, `compile` stops with `manifest-shape`.
The definition `manifest` in `node_modules/urn-forge/self/contract_language/contract_language.manifest.yaml` states each key and its rules, as a manifest itself.
The [booking example](#example) at the end of this page uses all constructs.

With no `manifest` in the config and no `--manifest`, a command reads the one `*.manifest.yaml` of the folder of the config.
A file with a name that is not the domain of its header stops `compile` with `manifest-name`.

The YAML is plain data: text, numbers, booleans, lists and maps, and each key is a name.
A YAML tag such as `!!binary`, a key that is a list or a map, and a merge key (`<<`) each stop `compile` with one `manifest-shape` problem at its line.
An anchor and its alias (`&a`, `*a`) are plain data, and they work.

| Section | Holds |
| --- | --- |
| `manifest` | The header: `namespace`, `domain`, `description` (what the domain is for, which the generated file gives on `DOMAIN`), `version` (major.minor.patch, read by `diff` and gate 5), and the optional `compatibility: { callers: ignore-unknown }` (refer to [diff](./cli#diff)). |
| `definitions` | The values: numbers, strings, objects, lists |
| `rules` | The text of each of your own rules |
| `operations` | Each operation: an input, the outputs, and their rules |

A name is lowercase snake_case: `^[a-z][a-z0-9_]{0,62}$`.
The `namespace` is a URN namespace: 2 to 32 lowercase letters, digits and hyphens, starting with a letter, such as `acme` or `my-shop`.
Each part then has a URN, `urn:<namespace>:<domain>:<definition|rule|operation>:<name>`, which `diff`, gate 5 and the JSON output use.
The domain, and each definition, rule and operation, has a `description`.
The generated code uses the `description` as a comment. `deprecated: true` marks a part `@deprecated`, and each live use of the part gets the warning `deprecated-use`.

## Definitions

| Key | For | Value |
| --- | --- | --- |
| `type` | All definitions, required | One of the eight types, or the name of another definition |
| `properties` | `object`, required | Its properties: the name of a definition, or a name with its own definition (`- address: street_address`) |
| `items` | `array`, required | The name of the definition of each item |
| `values` | `map`, required | The name of the definition of each value |
| `keys` | `map` | The name of a `string` definition, whose rules each key keeps. With no `keys`, a key is any text |
| `variants` | `union`, required | A list of definitions of different JSON types; or, with `tag`, each value of the tag to its object variant |
| `tag` | `union` | The name of a required property that each object variant has. Its value names the variant |
| `identifier` | `object` | A required property that is not an object or a list. It makes each object different from all other objects. |
| `rules` | All definitions | The rules that the value keeps |

The structure (`type`, `properties`, `items`, `values`, `keys`, `variants`, `tag`, `identifier`) tells what a value is.
Each condition that must be true of the value is a rule, also `required` and `enum`.

| `type` | A value | TypeScript |
| --- | --- | --- |
| `string` | Text | `string`, or the union of its `enum` choices |
| `integer` | A safe integer | `number` |
| `number` | A finite number | `number` |
| `boolean` | `true` or `false` | `boolean` |
| `object` | Named properties, and no others | `interface` |
| `array` | A list of items | `readonly T[]` |
| `map` | Named values: each key is a text, and each value keeps the rules of `values` | `{ readonly [key: string]: T }` |
| `union` | A value of one of its variants | `A \| B` |

There is no date type and no decimal type.
A date is a `string` with `format: date`.
A time is a `string` with `format: date-time` (`2026-11-24T19:00:00Z`).
Money is an `integer` of its smallest unit, such as cents.

- **An object** lists its properties.
A property is the name of a definition, and keeps the rules of that definition.
To give a property a different definition, write the name and the definition: `- address: street_address`.
Then the same name can be of different definitions in different objects.
You cannot make a property narrower in the object.
A property that `required` does not list is optional (`?` in TypeScript).
An object definition in `properties` embeds that object.
- **A list** has items of its `items` definition, with their rules.
The rules of the list, such as `maxItems`, apply to the full list.
- **A union** is a value of one of its variants.
With a `tag`, each variant is an object, and the value of its tag names it: `variants: { circle: circle, square: square }` with `tag: kind`.
A value with another tag breaks the rule `variant`.
With no `tag`, each variant is of a different JSON type (a string, a number, a bool, a list or an object), and the type of the value names it.
- **A map** has a value of its `values` definition for each key.
Use it where the keys are names that the contract does not know before, such as a count for each tag.
A key keeps the rules of its `keys` definition.
Where the keys are known, use an object.
- **A definition as a type**: `type: booking` makes a definition with the structure and rules of `booking`, and with its own rules.
Use this to give one kind of value two functions (`from_account` and `to_account`).
You can also use it to refer to an object by its identifier (`holder` of `type: customer_id`).

## Operations

```yaml
operations:
  seat_booking:
    description: Seat the party of a booking
    input: seat_request
    output:
      - booking: [was_confirmed, is_seated, keeps_the_party]
      - invalid_state: [was_not_confirmed, names_the_request]
```

| Key | Required | Value |
| --- | --- | --- |
| `input` | Yes | One object definition |
| `output` | Yes | One or more entries. `- <object>: [rule names]` is an answer with a value of that object, and the rules that are true for that answer. `- quote` is an output with no rule. With no definition of its name, `- harmless` is an output with no value. `- run: velocity` has one value of a definition of any type, and `- run: { value: velocity, rules: [rule names] }` has rules too |
| `rules` | No | Rules that are true for each answer |

There is no key for errors, states, callers or events.
A refusal is an output.
A stored record, the caller and the time are properties of the input.
An event is a property of an output.
Because the core returns exactly one output for each call, make sure that the rules of the outputs exclude each other.

### Guards

An output can have a guard, `when`, which tells the harness which output the core must answer:

```yaml
    output:
      - splat: { when: input.fall_speed > 2.0 * hard_fall }
      - thud: { when: input.fall_speed > hard_fall, rules: [names_the_fall] }
      - soft_landing: otherwise
```

- `when` is a condition on `input`, and it can use rules.
  It cannot read `output`.
- The core must answer the first output whose `when` is true, and `otherwise` when no `when` is true.
- If the core answers another output, the result is a `ContractViolation` with the rule `when`.
- Either each output has `when` and the last one is `otherwise`, or no output has `when`.
  A mix is `manifest-shape`.
- `otherwise` can also have rules: `- soft_landing: { when: otherwise, rules: [...] }`.
- For `diff` and gate 5, a changed `when` or a new order of the outputs is a breaking change.

The generated file gives `choose(operation, input)` for an operation whose outputs have `when`.
It gives the name of the output that the guards select, so that the core does not write the guards again:

```ts
land: (input) => {
  switch (choose('land', input)) {
    case 'thud': return answer('thud', impactOf(input));
    case 'soft_landing': return answer('soft_landing');
  }
}
```

TypeScript gives an error when the `switch` does not have a case for each output.
- A rule cannot have the name `when`.

## Rules

Each rule has a name, and its text is in one location: the top-level `rules` section, or the standard set.
Definitions, outputs and operations apply rules by their names.

```yaml
rules:
  at_least:
    description: The value is the bound or more
    parameters: [limit]
    rule: self >= limit
    failure_message: Must be at least {limit}
```

| Key | Required | Value |
| --- | --- | --- |
| `description` | Yes | What the rule checks, and why, for a reader of the manifest |
| `rule` | Yes | An expression that gives `true` if the value keeps the rule |
| `failure_message` | Yes, for a rule that is applied | What a failure says when the rule breaks: the `failure_message` of each failure in a result. `{name}` puts the argument of a parameter in the text. A list gets `, ` between its items |
| `parameters` | No | Names of definitions, each a parameter with the type of its definition. Or a map of names to definitions: `{ rise: velocity, push: velocity }`, so that two parameters can have one definition |

Apply a rule with no parameter by its name only (`- uniqueItems`).
Apply a rule with one parameter as `- minimum: 1`, and a rule with more parameters as a map: `- between: { low: 1, high: 9 }`.
The argument must be a valid value of the definition of the parameter.
If not, `compile` stops with `rule-argument`.
Your own rule cannot have the name of a standard rule.

| Applied to | The rule reads |
| --- | --- |
| A definition | `self`: the value |
| An output: `- quote: [fits_express]` | `input`, and `output`: that object |
| An output with one value: `- run: { value: velocity, rules: [...] }` | `input`, and `output`: the value |
| An output with no value: `- harmless` | `input` only |
| The `rules` of an operation | `input`, and `output` if the operation has one output |

### The standard rules

The standard rules are the common checks that URN Forge includes.
They have declarations like all other rules.
If you apply a standard rule to a different type, `compile` stops with `rule-type`.
The text of your own rules follows [the rule syntax](./syntax).

| Rule | For | Argument |
| --- | --- | --- |
| `enum`, `const` | `string` | A list of strings; a string |
| `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum` | `integer`, `number` | A number |
| `multipleOf` | `integer` | An integer of 1 or more |
| `minLength`, `maxLength` | `string` | An integer of 0 or more |
| `pattern` | `string` | A regular expression. It matches part of the text, so anchor it with `^…$` |
| `format` | `string` | `date` or `date-time` (with fractions of a second, and `Z` or an offset such as `+02:00`) |
| `minItems`, `maxItems` | `array` | An integer of 0 or more |
| `uniqueItems` | `array` | none |
| `required` | `object` | A list of property names |

Each standard rule has a failure message, such as `Must be at least {bound}`.
For a set of permitted numbers, use `minimum` and `maximum`, or your own rule.

## Rules that a rule uses

A rule or a `when` can use a rule by its name, with an argument for each parameter, in their order:

```yaml
rules:
  can_kick:
    description: A wanderer beside a wall can kick when it clings or falls fast
    parameters: { speed: velocity }
    rule: input.wall != 0 && (input.clinging || input.fall_speed > speed)
  kicks:
    description: A kick needs a press against a wall
    rule: input.pressed && can_kick(100.0)
    failure_message: A kick needs a press against a wall
```

- The compiler puts the rule that it uses in place, with each argument in place of its parameter.
- A rule can be in another rule where its own text can be.
  A rule that reads `output` cannot be in a `when`, and a rule that reads `self` can only be in a rule of a definition.
- A rule of a definition can use a standard rule: `maximum(2000.0)`.
- A rule cannot use itself, and cannot have the name of a function of the rule language, for example `size`.
- A rule that is only in other rules needs no `failure_message`.
- A deprecated rule in another rule gives the warning `deprecated-use`.

`diff` and gate 5 compare each rule with the rules that it uses in place.
Thus an expression that moves into a rule that another rule uses is no change.
A change of such a rule is a change of each rule that uses it.

## Retire a part

1. Add `deprecated: true` to the definition, rule or operation.
2. In its `description`, tell what to use in its place.
3. Run `npx urn-forge compile`.
The generated code marks the part `@deprecated`.
Each live part that uses it gets a `deprecated-use` warning.
4. When no caller uses the part, remove it, and increase the major version.

## Example

<<< @/../packages/urn-forge/tests/fixtures/booking/booking.manifest.yaml

# urn-forge plan: a description of the domain

Dec 1, 2026

Each definition, rule and operation of a manifest has a `description`, but the domain has none.
A reader of a manifest, or of its generated file, must find what the domain is for in other files.
This plan adds `description` to the header of a manifest.

## Decisions

| # | Question | Decision |
| --- | --- | --- |
| 1 | Necessary or optional | Necessary, as the `description` of each other part. A header with no `description` is `manifest-shape`. The text must have a character that is not a space, as each other description |
| 2 | Where it is used | In the generated file, as the doc comment of `DOMAIN`, so an editor shows it on the URN of the domain. `init` writes one in the starter |
| 3 | `diff` and gate 5 | A change of the description is no change of the contract, as for each other description |
| 4 | The version | 0.5.0, with the declared shell: this pull request is not merged |

## Migration

Add `description` to the `manifest` header of each manifest, for example:

```yaml
manifest:
  namespace: acme
  domain: billing
  description: The bills of a customer, and how a bill is split
  version: 0.1.0
```

## Build order

One commit after this plan: the header, `self/`, the generated file, the starter, the fixtures and the docs, with the tests.

## Acceptance

- A header with no `description` fails with `manifest-shape`, at the line of the header.
- The generated file has the description as the doc comment of `DOMAIN`.
- `diff` gives no change for a new description.

## What was built

The header, `self/`, the generated file, the starter, the fixtures and the docs, as the plan says.

Changes from the plan:

- **The standard set of rules is a manifest too**, so it has a description of its domain.
- **A description with `: ` in it must be in quotes.**
  The first text of the fixture and of the starter had one, and the YAML did not parse.
  Both now have text with no colon.

The sabotages, each caught:

1. A description that is not necessary → the test of a header with no description.
2. No description on `DOMAIN` → the test that the committed generated file is the file that `compile` gives.

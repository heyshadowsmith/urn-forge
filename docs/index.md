---
layout: home

hero:
  name: URN Forge
  text: '<span class="uf-hl">Declare your domain.</span><span class="uf-hl">Generate strict boundaries.</span>'
  tagline: "One contract becomes code, a domain harness, and verifications your agents use to implement the rest."
---

## Contract Declaration

<div class="uf-build" data-threads-root>

<FlowManifest />

<div class="uf-build-step" data-build="header" data-hide="1 2 3 4">

### Universal Resource Naming

A contract starts with a header that names it.
The namespace says who owns the contract, and the domain says what it covers.
Together they make the name of the contract: a URN, a standard form of name that starts with `urn:`.
Each definition, rule and operation, down to a single field, gets a URN of its own under that name.

---

<RequestLine small />

The name of this contract:

<p class="uf-urn" translate="no">urn:<span class="uf-t uf-t5" data-thread="5" data-thread-button role="button" tabindex="0" aria-pressed="false" aria-label="Follow the namespace: shadow-arena">shadow-arena</span>:<span class="uf-t uf-t6" data-thread="6" data-thread-button role="button" tabindex="0" aria-pressed="false" aria-label="Follow the domain: admissions">admissions</span></p>

<ManifestDiff class="uf-step-diff" build="header" />

</div>

<div class="uf-build-step" data-build="definitions" data-hide="1">

### Definitions

A definition says what a value is: its type, and the rules that each value keeps.
An answer is a value too, so each answer has a definition.

---

<RequestLine marks="words" small />

A visitor is an object with an `age`, a whole number of 0 or more.
A refusal is an answer, so it has a definition too.

<ManifestDiff class="uf-step-diff" build="definitions" />

</div>

<div class="uf-build-step" data-build="rules" data-hide="1 2">

### Rules

A rule is a condition with a name, and it must be true.
It reads `input`, what the caller sent, and `output`, the answer.
When it is false, its failure message says why.

---

<RequestLine marks="phrases" small :threads="[3, 4]" />

`is_adult` is true when the age is 18 or more, and `is_minor` when it is under 18.

<ManifestDiff class="uf-step-diff" build="rules" />

</div>

<div class="uf-build-step" data-build="operation" data-hide="2 3 4">

### Operations

An operation is one thing that the domain does.
It takes one input, and gives one of its answers.
Each answer lists the rules that must be true when the operation gives it.

---

<RequestLine marks="phrases" small :threads="[1]" />

`admit` takes a visitor.
It answers with the visitor, who comes in, if `is_adult` is true, or with a refusal if `is_minor` is true.
The contract is complete.

<ManifestDiff class="uf-step-diff" build="operation" />

</div>

</div>

## Code Generation

Explained soon...

## Domain Harnessing

Explained soon...

## Code Verification

Explained soon...

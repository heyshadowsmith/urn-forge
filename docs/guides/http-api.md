# Build an HTTP API

URN Forge does not serve HTTP.
It has no router, and it does not read requests.
Your route handlers are the shell: they read the request, use the harness, and send the answer.
This page shows an HTTP API for the restaurant booking of [the manifest reference](/reference/manifest#example).
The API uses `node:http` and has no dependency.
CI starts the code of this page and sends requests to it.

## The parts

The domain is in the folder `booking`, and the API is in the folder `booking-api` beside it:

| Part | File | What it does in the API |
| --- | --- | --- |
| The manifest | `booking/booking.manifest.yaml` | The contract: the input of each request, and each possible answer |
| The core | `booking/core.ts` | Decides the answer. It does not read the network, the database or the clock |
| The generated file | `booking/generated/booking.generated.ts` | The types, `check` and `runOperation`. Do not edit it |
| The shell | `booking-api/server.ts` | Reads the request, loads the booking, uses `runOperation`, and stores and sends the answer |

The operation `seat_booking` has two outputs:

- `booking`, when the booking was confirmed.
  Its state becomes `seated`.
- `invalid_state`, a refusal, when the booking was not confirmed.

## The core

The core is one function for each operation.
It decides, and it does nothing more:

<<< @/../packages/urn-forge/tests/fixtures/booking/core.ts

## The shell

The shell has the route `POST /bookings/:reference/seat`:

<<< @/../packages/urn-forge/tests/fixtures/booking-api/server.ts

For each request, the shell does these steps:

1. It checks the reference with `check`, before the reference goes to the store.
2. It loads the stored booking, and puts it in the input.
The core does not read the store.
3. It starts the core through `runOperation`, which checks the input and the answer.
4. It stores the booking only if the answer is `booking`.
5. It sends the answer with the HTTP status of the result.

The store is an interface.
In production, it is a database.
In a test, it is a `Map`.

## Each result as an HTTP status

| Result | HTTP status | Body |
| --- | --- | --- |
| The output `booking` | `200` | The seated booking |
| The output `invalid_state`, a refusal | `409` | The reference and the state of the booking |
| `InputRejected` | `422` | The failures: the definition, the rule, the path and the failure message of each |
| No stored booking for the reference | `404` | `not_found` |
| `ContractViolation` | `500` | `internal`. The shell does not send the answer, and it logs the failures |

A refusal is an answer, so it has a status of its own.
`InputRejected` is the fault of the caller, and its failures tell the caller what to correct.
`ContractViolation` is a bug in the core.
The wrong answer does not go to the caller or to the store.

## Add the shell to the config

Put each file of the API in `shell`:

```ts
import { defineConfig } from 'urn-forge/config';

export default defineConfig({
  domains: [
    {
      manifest: 'booking/booking.manifest.yaml',
      out: 'booking/generated',
      core: 'booking/core.ts',
      features: 'booking/features',
      shell: ['booking-api', 'booking/features/support'],
    },
  ],
});
```

Gate 2 of `verify` then checks each file of `booking-api`:

- If a route starts `core.seat_booking(…)` directly, gate 2 fails with `direct-call`.
- If a file that is not in `shell` imports the core, gate 2 fails with `outside-shell`.

Thus each route uses the harness, and a new file that uses the core is a change of the config, which a person reviews.

## Start the server

Give the API a store, and start it:

```ts
import { bookingApi } from './booking-api/server.js';
import type { Booking } from './booking/generated/booking.generated.js';

const bookings = new Map<string, Booking>();
bookingApi({
  get: async (reference) => bookings.get(reference),
  put: async (booking) => void bookings.set(booking.reference, booking),
}).listen(3000);
```

If the state of `ABCDEFGH` in the store is `confirmed`, this request seats it:

```bash
curl -i -X POST localhost:3000/bookings/ABCDEFGH/seat
```

```text
HTTP/1.1 200 OK
content-type: application/json

{"reference":"ABCDEFGH","party_size":4,"state":"seated","starts_at":"2026-11-24T19:00:00Z","ends_at":"2026-11-24T21:00:00Z","contact":{"email":"ada@example.com"}}
```

If the state of `QRSTUVWX` is `cancelled`, the core refuses it:

```text
HTTP/1.1 409 Conflict
content-type: application/json

{"reference":"QRSTUVWX","state":"cancelled"}
```

A reference that breaks its rule does not go to the store:

```text
HTTP/1.1 422 Unprocessable Entity
content-type: application/json

{"error":"input_rejected","failures":[{"definition":"reference","rule":"pattern","path":"","failure_message":"Must match ^[A-Z]{8}$"}]}
```

## Test the API

The scenarios test the core through the harness, with no HTTP.
`npx urn-forge test` starts them.
A test of the API examines only what the shell adds: the route, the status of each result, and the store.

This test puts a bug in the core: the core seats a cancelled booking.

<<< @/../packages/urn-forge/tests/api.test.ts#contract-violation

The harness stops the wrong answer.
The caller gets `500`, the store keeps the cancelled booking, and the log names the rule `was_confirmed`.

## What URN Forge does not do for an API

URN Forge does not have these parts at this time.
Put them in the shell:

- The routes, the HTTP methods and the status codes.
- The authentication of the caller.
- An OpenAPI document.
- The database, and the lock or the transaction around a load and a store.

## Related pages

- [The methodology](/methodology): the core, the shell and the harness
- [The manifest](/reference/manifest)
- [The CLI and the config](/reference/cli): the gates and the codes

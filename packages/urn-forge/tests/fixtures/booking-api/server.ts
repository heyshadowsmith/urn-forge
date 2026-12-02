// The shell of the booking example as an HTTP API, with node:http and no dependency. It reads the request,
// loads the stored booking, calls the core through runOperation, and stores and sends the answer.
import { createServer, type Server, type ServerResponse } from 'node:http';
import { core } from '../booking/core.js';
import { check, runOperation, type Booking, type OperationResult } from '../booking/generated/booking.generated.js';

/** Where the API keeps the bookings: a database in production, a Map in a test. */
export interface BookingStore {
  get(reference: string): Promise<Booking | undefined>;
  put(booking: Booking): Promise<void>;
}

/** The HTTP status of each output of seat_booking: the answer, and the refusal. */
const STATUS = { booking: 200, invalid_state: 409 } as const;

/** The HTTP status and the body of a result of the harness. */
function toResponse(result: OperationResult<'seat_booking'>): [number, unknown] {
  if (result.ok) return [STATUS[result.output], result.value];
  // InputRejected is the fault of the caller. ContractViolation is a bug in the core: do not send its answer.
  if (result.kind === 'InputRejected') return [422, { error: 'input_rejected', failures: result.failures }];
  console.error('seat_booking broke the contract', result.failures);
  return [500, { error: 'internal' }];
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

/** The API: POST /bookings/:reference/seat. */
export function bookingApi(store: BookingStore): Server {
  return createServer(async (request, response) => {
    const route = /^\/bookings\/([^/]+)\/seat$/.exec(request.url ?? '');
    if (request.method !== 'POST' || !route?.[1]) return send(response, 404, { error: 'not_found' });

    // Check the reference before it goes to the store.
    const reference = check('reference', decodeURIComponent(route[1]));
    if (!reference.ok) return send(response, 422, { error: 'input_rejected', failures: reference.failures });

    const stored_booking = await store.get(reference.value);
    if (!stored_booking) return send(response, 404, { error: 'not_found' });

    const result = runOperation(core, 'seat_booking', { reference: reference.value, stored_booking });
    if (result.ok && result.output === 'booking') await store.put(result.value);
    send(response, ...toResponse(result));
  });
}

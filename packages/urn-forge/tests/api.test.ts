/**
 * The HTTP API of the booking fixture, which the docs show: each result of the harness becomes an HTTP
 * status, and only a correct answer goes to the store.
 */
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingApi, type BookingStore } from './fixtures/booking-api/server.js';
import { core } from './fixtures/booking/core.js';
import { answer, type Booking } from './fixtures/booking/generated/booking.generated.js';

const confirmed: Booking = {
  reference: 'ABCDEFGH',
  party_size: 4,
  state: 'confirmed',
  starts_at: '2026-11-24T19:00:00Z',
  ends_at: '2026-11-24T21:00:00Z',
  contact: { email: 'ada@example.com' },
};

function memoryStore(...initial: Booking[]): BookingStore & { bookings: Map<string, Booking> } {
  const bookings = new Map(initial.map((b) => [b.reference, b]));
  return {
    bookings,
    get: (reference) => Promise.resolve(bookings.get(reference)),
    put: (booking) => {
      bookings.set(booking.reference, booking);
      return Promise.resolve();
    },
  };
}

const servers: { close(): unknown }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  vi.restoreAllMocks();
});

/** Starts the API on a free port, and sends one POST. */
async function seat(store: BookingStore, path: string) {
  const server = bookingApi(store);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST' });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('the booking API', () => {
  it('seats a confirmed booking with 200, and stores it', async () => {
    const store = memoryStore(confirmed);
    const { status, body } = await seat(store, '/bookings/ABCDEFGH/seat');
    expect(status).toBe(200);
    expect(body).toMatchObject({ reference: 'ABCDEFGH', state: 'seated' });
    expect(store.bookings.get('ABCDEFGH')?.state).toBe('seated');
  });

  it('refuses a cancelled booking with 409, and stores nothing', async () => {
    const store = memoryStore({ ...confirmed, state: 'cancelled' });
    const { status, body } = await seat(store, '/bookings/ABCDEFGH/seat');
    expect(status).toBe(409);
    expect(body).toEqual({ reference: 'ABCDEFGH', state: 'cancelled' });
    expect(store.bookings.get('ABCDEFGH')?.state).toBe('cancelled');
  });

  it('rejects a reference that breaks its rule with 422, and names the rule', async () => {
    const { status, body } = await seat(memoryStore(confirmed), '/bookings/abc/seat');
    expect(status).toBe(422);
    expect(body).toMatchObject({ error: 'input_rejected', failures: [{ definition: 'reference', rule: 'pattern' }] });
  });

  it('rejects a stored booking that breaks a rule with 422', async () => {
    const store = memoryStore({ ...confirmed, party_size: 8 });
    const { status, body } = await seat(store, '/bookings/ABCDEFGH/seat');
    expect(status).toBe(422);
    expect(body).toMatchObject({ error: 'input_rejected', failures: [{ rule: 'large_party_pays_deposit' }] });
  });

  it('answers 404 for a booking that is not stored, and for another route', async () => {
    expect((await seat(memoryStore(), '/bookings/ABCDEFGH/seat')).status).toBe(404);
    expect((await seat(memoryStore(confirmed), '/bookings/ABCDEFGH')).status).toBe(404);
  });

  // #region contract-violation
  it('answers 500 for a core that breaks the contract, and stores nothing', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    // A bug: the core seats a cancelled booking.
    vi.spyOn(core, 'seat_booking').mockImplementation(({ stored_booking }) => answer('booking', { ...stored_booking, state: 'seated' }));
    const store = memoryStore({ ...confirmed, state: 'cancelled' });
    const { status, body } = await seat(store, '/bookings/ABCDEFGH/seat');
    expect(status).toBe(500);
    expect(body).toEqual({ error: 'internal' });
    expect(store.bookings.get('ABCDEFGH')?.state).toBe('cancelled');
    expect(console.error).toHaveBeenCalledWith('seat_booking broke the contract', [expect.objectContaining({ rule: 'was_confirmed' })]);
  });
  // #endregion contract-violation
});

// Integration test: real Express app + real Postgres (`docker compose up -d db`).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';
import { config } from '../config.js';
import { runMigrations } from '../db/migrations.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
let server: Server;
let baseUrl: string;
let ambulanceId: string;
const bookingIds: string[] = [];

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ambulances (call_sign, registration_number, type) VALUES ('TEST-STATUS', 'TEST-STATUS', 'BLS') RETURNING id`,
  );
  ambulanceId = rows[0]!.id;

  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await pool.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [bookingIds]);
  await pool.query('DELETE FROM ambulances WHERE id = $1', [ambulanceId]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

const setStatus = (id: string, status: string, note?: string) =>
  call('PATCH', `/bookings/${id}/status`, note === undefined ? { status } : { status, note });

async function requestedBooking(): Promise<string> {
  const { json } = await call('POST', '/bookings', {
    patientName: 'Status Test',
    callerPhone: '+919000000000',
    pickupAddress: 'Test address',
    pickupLat: 17.43,
    pickupLng: 78.44,
    destinationHospital: 'Test Hospital',
  });
  bookingIds.push(json.id);
  return json.id;
}

/** A booking moved through the real endpoints to `upTo`, on our test ambulance. */
async function bookingAt(upTo: 'assigned' | 'en_route' | 'at_pickup' | 'to_hospital' | 'completed'): Promise<string> {
  const id = await requestedBooking();
  expect((await call('POST', `/bookings/${id}/assign`, { ambulanceId })).status).toBe(200);
  const steps: readonly string[] = ['en_route', 'at_pickup', 'to_hospital', 'completed'];
  // indexOf('assigned') is -1, so slice(0, 0) runs no steps.
  for (const step of steps.slice(0, steps.indexOf(upTo) + 1)) {
    expect((await setStatus(id, step)).status).toBe(200);
  }
  return id;
}

async function ourAmbulance() {
  const { json } = await call('GET', '/ambulances');
  return json.items.find((a: { id: string }) => a.id === ambulanceId);
}

describe('PATCH /bookings/:id/status: happy path', () => {
  it('walks assigned, en_route, at_pickup, to_hospital, completed, with one history row per move', async () => {
    const id = await bookingAt('assigned');

    expect((await setStatus(id, 'en_route')).json.status).toBe('en_route');
    expect((await setStatus(id, 'at_pickup')).json.status).toBe('at_pickup');
    expect((await setStatus(id, 'to_hospital')).json.status).toBe('to_hospital');
    const { status, json } = await setStatus(id, 'completed', 'Handed over at Osmania General');

    expect(status).toBe(200);
    expect(json.status).toBe('completed');
    expect(json.ambulanceId).toBe(ambulanceId); // kept as a record of who served it
    expect(json.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'requested', 'assigned', 'en_route', 'at_pickup', 'to_hospital', 'completed',
    ]);
    expect(json.history.at(-1)).toMatchObject({
      fromStatus: 'to_hospital',
      ambulanceId,
      note: 'Handed over at Osmania General',
    });
  });

  it('completing frees the ambulance: available again and assignable to a new booking', async () => {
    const id = await bookingAt('to_hospital');
    expect(await ourAmbulance()).toMatchObject({ status: 'busy', activeBookingId: id });

    await setStatus(id, 'completed');

    expect(await ourAmbulance()).toMatchObject({ status: 'available', activeBookingId: null });
    const next = await requestedBooking();
    expect((await call('POST', `/bookings/${next}/assign`, { ambulanceId })).status).toBe(200);
    await setStatus(next, 'cancelled', 'Test cleanup');
  });

  it('cancelling en route frees the ambulance and stores the reason', async () => {
    const id = await bookingAt('en_route');

    const { status, json } = await setStatus(id, 'cancelled', 'Patient taken by family');

    expect(status).toBe(200);
    expect(json.history.at(-1)).toMatchObject({
      fromStatus: 'en_route',
      toStatus: 'cancelled',
      note: 'Patient taken by family',
    });
    expect(await ourAmbulance()).toMatchObject({ status: 'available' });
  });

  it('cancelling at pickup (patient refuses transport) frees the ambulance', async () => {
    const id = await bookingAt('at_pickup');

    const { status, json } = await setStatus(id, 'cancelled', 'Patient refused transport');

    expect(status).toBe(200);
    expect(json.history.at(-1)).toMatchObject({ fromStatus: 'at_pickup', toStatus: 'cancelled' });
    expect(await ourAmbulance()).toMatchObject({ status: 'available', activeBookingId: null });
  });

  it('cancels a requested booking that never had an ambulance', async () => {
    const { status, json } = await setStatus(await requestedBooking(), 'cancelled', 'Duplicate call');
    expect(status).toBe(200);
    expect(json).toMatchObject({ status: 'cancelled', ambulanceId: null });
  });
});

describe('PATCH /bookings/:id/status: invalid moves are 409', () => {
  it.each([
    ['requested', 'en_route', 'Cannot move booking from requested to en_route'],
    ['assigned', 'at_pickup', 'Cannot move booking from assigned to at_pickup'],
    ['assigned', 'completed', 'Cannot move booking from assigned to completed'],
    ['en_route', 'en_route', 'Cannot move booking from en_route to en_route'],
    ['at_pickup', 'completed', 'Cannot move booking from at_pickup to completed'],
    ['to_hospital', 'at_pickup', 'Cannot move booking from to_hospital to at_pickup'],
    ['to_hospital', 'cancelled', 'Cannot cancel a booking that is to_hospital'],
    ['completed', 'en_route', 'Booking is already completed'],
    ['completed', 'cancelled', 'Booking is already completed'],
  ] as const)('%s -> %s', async (from, to, message) => {
    const id = from === 'requested' ? await requestedBooking() : await bookingAt(from);

    const { status, json } = await setStatus(id, to, to === 'cancelled' ? 'reason' : undefined);

    expect(status).toBe(409);
    expect(json.error).toEqual({ code: 'invalid_transition', message });
    // Nothing changed: status and history are exactly as before.
    const after = await call('GET', `/bookings/${id}`);
    expect(after.json.status).toBe(from);
    expect(after.json.history.at(-1).toStatus).toBe(from);
    // Leave the ambulance free for the next case.
    if (['assigned', 'en_route', 'at_pickup'].includes(from)) await setStatus(id, 'cancelled', 'Test cleanup');
    if (from === 'to_hospital') await setStatus(id, 'completed');
  });

  it('a 409 on an active booking does not free the ambulance', async () => {
    const id = await bookingAt('to_hospital');
    expect((await setStatus(id, 'cancelled', 'Too late')).status).toBe(409);
    expect(await ourAmbulance()).toMatchObject({ status: 'busy', activeBookingId: id });
    await setStatus(id, 'completed');
  });
});

describe('PATCH /bookings/:id/status: concurrency', () => {
  it('two parallel "completed" requests: one succeeds, the other gets 409', async () => {
    const id = await bookingAt('to_hospital');

    const results = await Promise.all([setStatus(id, 'completed'), setStatus(id, 'completed')]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.json.error.message).toBe('Booking is already completed');
    const { json } = await call('GET', `/bookings/${id}`);
    expect(json.history.filter((h: { toStatus: string }) => h.toStatus === 'completed')).toHaveLength(1);
  });
});

describe('PATCH /bookings/:id/status: bad requests', () => {
  it('400 when cancelling without a reason', async () => {
    const id = await requestedBooking();
    for (const body of [{ status: 'cancelled' }, { status: 'cancelled', note: '   ' }]) {
      const { status, json } = await call('PATCH', `/bookings/${id}/status`, body);
      expect(status).toBe(400);
      expect(json.error.details).toEqual([
        { field: 'note', message: 'note (the cancellation reason) is required when cancelling' },
      ]);
    }
  });

  it.each(['assigned', 'requested', 'flying'])('400 for status %j, pointing to /assign', async (s) => {
    const { status, json } = await setStatus(await requestedBooking(), s);
    expect(status).toBe(400);
    expect(json.error.details[0]).toEqual({
      field: 'status',
      message:
        'status must be en_route, at_pickup, to_hospital, completed or cancelled (use POST /bookings/:id/assign to assign)',
    });
  });

  it('400 for a missing body or unknown field', async () => {
    const id = await requestedBooking();
    expect((await call('PATCH', `/bookings/${id}/status`)).status).toBe(400);
    expect((await call('PATCH', `/bookings/${id}/status`, { status: 'en_route', ambulanceId })).status).toBe(400);
  });

  it('404 for an unknown booking, 400 for a non-UUID id', async () => {
    const missing = await setStatus('00000000-0000-4000-8000-000000000000', 'en_route');
    expect(missing.status).toBe(404);
    expect(missing.json.error.code).toBe('booking_not_found');
    expect((await setStatus('nope', 'en_route')).status).toBe(400);
  });
});

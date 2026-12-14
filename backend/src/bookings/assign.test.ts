// Integration test: real Express app + real Postgres (`docker compose up -d db`).
// Requests run truly in parallel: the app's pool gives each one its own connection,
// so the two transactions really do race inside Postgres.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';
import { config } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import { haversineKm } from '../domain/dispatch.js';
import { estimateEta } from '../domain/eta.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
let server: Server;
let baseUrl: string;

// An odd spot that no seed ambulance sits on, so auto-assign picks our test units
// (distance 0) and never takes a seed ambulance or one from another test file.
const SPOT = { lat: 17.5123, lng: 78.5123 };
const bookingIds: string[] = [];
let ambA: string;
let ambB: string;
let ambOff: string;
let ambNoLocation: string;

async function insertAmbulance(callSign: string, onDuty: boolean): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ambulances (call_sign, registration_number, type, is_on_duty, current_lat, current_lng, location_updated_at)
     VALUES ($1, $1, 'BLS', $2, $3, $4, now()) RETURNING id`,
    [callSign, onDuty, SPOT.lat, SPOT.lng],
  );
  return rows[0]!.id;
}

async function createBooking(pickup = SPOT): Promise<string> {
  const res = await fetch(`${baseUrl}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientName: 'Race Test',
      callerPhone: '+919000000000',
      pickupAddress: 'Test spot',
      pickupLat: pickup.lat,
      pickupLng: pickup.lng,
      destinationHospital: 'Test Hospital',
    }),
  });
  const { id } = await res.json();
  bookingIds.push(id);
  return id;
}

async function assign(bookingId: string, ambulanceId?: string) {
  const res = await fetch(`${baseUrl}/bookings/${bookingId}/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ambulanceId ? { ambulanceId } : {}),
  });
  return { status: res.status, json: await res.json() };
}

/** Closes every test booking, so our ambulances are free again for the next test. */
async function freeAmbulances() {
  await pool.query(
    `UPDATE bookings SET status = 'cancelled' WHERE id = ANY($1::uuid[]) AND status <> 'requested'`,
    [bookingIds],
  );
}

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();
  ambA = await insertAmbulance('TEST-RACE-A', true);
  ambB = await insertAmbulance('TEST-RACE-B', true);
  ambOff = await insertAmbulance('TEST-RACE-OFF', false);
  // On duty but has never reported a location: can be chosen by hand, never auto-picked.
  ambNoLocation = (
    await pool.query<{ id: string }>(
      `INSERT INTO ambulances (call_sign, registration_number, type) VALUES ('TEST-RACE-NOLOC', 'TEST-RACE-NOLOC', 'BLS') RETURNING id`,
    )
  ).rows[0]!.id;

  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  // Bookings first: their history rows reference the ambulances.
  await pool.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [bookingIds]);
  await pool.query('DELETE FROM ambulances WHERE id = ANY($1::uuid[])', [[ambA, ambB, ambOff, ambNoLocation]]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('POST /bookings/:id/assign: concurrency', () => {
  // Repeated, because a race that only shows up sometimes is still a bug.
  it.each([1, 2, 3, 4, 5])(
    'round %i: two bookings racing for the same ambulance, exactly one wins',
    async () => {
      await freeAmbulances();
      const [b1, b2] = [await createBooking(), await createBooking()];

      const results = await Promise.all([assign(b1, ambA), assign(b2, ambA)]);
      const winners = results.filter((r) => r.status === 200);
      const losers = results.filter((r) => r.status === 409);

      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(winners[0]!.json).toMatchObject({ status: 'assigned', ambulanceId: ambA });
      // 'ambulance_unavailable' comes from the check made AFTER taking the row lock.
      // Without the lock both would pass that check and the loser would hit the unique
      // index instead ('ambulance_conflict'), so this proves the lock did its job.
      expect(losers[0]!.json.error.code).toBe('ambulance_unavailable');

      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM bookings WHERE ambulance_id = $1 AND status = 'assigned'`,
        [ambA],
      );
      expect(rows[0].n).toBe(1);
    },
  );

  it('two parallel auto-assigns get different ambulances', async () => {
    await freeAmbulances();
    const [b1, b2] = [await createBooking(), await createBooking()];

    const [r1, r2] = await Promise.all([assign(b1), assign(b2)]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(new Set([r1.json.ambulanceId, r2.json.ambulanceId])).toEqual(new Set([ambA, ambB]));
  });

  it('the same booking assigned twice in parallel: one wins, one is told it is already assigned', async () => {
    await freeAmbulances();
    const booking = await createBooking();

    const results = await Promise.all([assign(booking, ambA), assign(booking, ambB)]);
    const codes = results.map((r) => r.status).sort();

    expect(codes).toEqual([200, 409]);
    const loser = results.find((r) => r.status === 409)!;
    expect(loser.json.error).toEqual({
      code: 'invalid_transition',
      message: 'Cannot move booking from assigned to assigned',
    });
  });
});

describe('POST /bookings/:id/assign: single requests', () => {
  it('auto-assigns the nearest free ambulance and records why in the history', async () => {
    await freeAmbulances();
    const booking = await createBooking();

    const { status, json } = await assign(booking);

    expect(status).toBe(200);
    expect(json.status).toBe('assigned');
    expect([ambA, ambB]).toContain(json.ambulanceId);
    expect(json.history).toHaveLength(2);
    expect(json.history[1]).toMatchObject({ fromStatus: 'requested', toStatus: 'assigned', ambulanceId: json.ambulanceId });
    expect(json.history[1].note).toMatch(/^Auto-assigned TEST-RACE-[AB], nearest free unit \(0\.0 km, ETA 1 min\)$/);
  });

  it('auto-assign quotes an ETA and stores it on the booking', async () => {
    await freeAmbulances();
    const before = Date.now();
    const { json } = await assign(await createBooking());

    // The ambulance is at the pickup, so the ETA is only the turnout minute.
    expect(json).toMatchObject({ pickupDistanceKm: 0, etaMinutes: 1 });
    const etaAt = Date.parse(json.etaAt);
    expect(etaAt - Date.parse(json.history[1].changedAt)).toBe(60_000); // assigned time + 1 min, exactly
    expect(etaAt).toBeGreaterThanOrEqual(before + 60_000 - 1000);
  });

  it('manual assign estimates the ETA from the chosen ambulance\'s distance', async () => {
    await freeAmbulances();
    const farPickup = { lat: SPOT.lat + 0.045, lng: SPOT.lng }; // about 5 km north of the ambulances
    const { status, json } = await assign(await createBooking(farPickup), ambB);

    const km = haversineKm(SPOT, farPickup);
    const eta = estimateEta(km);
    expect(status).toBe(200);
    expect(json.pickupDistanceKm).toBeCloseTo(km, 6);
    expect(json.etaMinutes).toBe(eta.minutes);
    expect(json.history[1].note).toBe(`Manually assigned TEST-RACE-B (${km.toFixed(1)} km, ETA ${eta.minutes} min)`);
  });

  it('manual assign of an ambulance with no known location: assigned, but no ETA', async () => {
    await freeAmbulances();
    const { status, json } = await assign(await createBooking(), ambNoLocation);
    expect(status).toBe(200);
    expect(json).toMatchObject({ status: 'assigned', pickupDistanceKm: null, etaMinutes: null, etaAt: null });
    expect(json.history[1].note).toBe('Manually assigned TEST-RACE-NOLOC (location unknown, no ETA)');
  });

  it('a new booking has no ETA until it is assigned', async () => {
    const res = await fetch(`${baseUrl}/bookings/${await createBooking()}`);
    expect(await res.json()).toMatchObject({ pickupDistanceKm: null, etaMinutes: null, etaAt: null });
  });

  it('accepts an empty body (no JSON at all) as auto-assign', async () => {
    await freeAmbulances();
    const booking = await createBooking();
    const res = await fetch(`${baseUrl}/bookings/${booking}/assign`, { method: 'POST' });
    expect(res.status).toBe(200);
  });

  it('manual assign records the dispatcher choice', async () => {
    await freeAmbulances();
    const { status, json } = await assign(await createBooking(), ambB);
    expect(status).toBe(200);
    expect(json.history[1].note).toBe('Manually assigned TEST-RACE-B (0.0 km, ETA 1 min)');
  });

  it('409 when the chosen ambulance is off duty', async () => {
    const { status, json } = await assign(await createBooking(), ambOff);
    expect(status).toBe(409);
    expect(json.error).toEqual({ code: 'ambulance_unavailable', message: 'TEST-RACE-OFF is off duty' });
  });

  it('409 when the booking is not requested any more', async () => {
    await freeAmbulances();
    const booking = await createBooking();
    await pool.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [booking]);
    const { status, json } = await assign(booking, ambA);
    expect(status).toBe(409);
    expect(json.error.code).toBe('invalid_transition');
  });

  it('404 for an unknown booking or ambulance', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await assign(missing, ambA)).json.error.code).toBe('booking_not_found');
    const r = await assign(await createBooking(), missing);
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('ambulance_not_found');
  });

  it('400 for a bad ambulanceId or unknown body field', async () => {
    const booking = await createBooking();
    for (const body of [{ ambulanceId: 'nope' }, { ambulance: ambA }]) {
      const res = await fetch(`${baseUrl}/bookings/${booking}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(400);
    }
  });
});

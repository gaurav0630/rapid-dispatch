// Integration test: real Express app + real Postgres (`docker compose up -d db`).
// The bookings live on a day in 2001, so no other test's data can land in the same day.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';
import { config } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import { todayLocal } from './repository.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
let server: Server;
let baseUrl: string;
const ambulanceIds: string[] = [];
const bookingIds: string[] = [];

async function addAmbulance(callSign: string, type: 'ALS' | 'BLS') {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ambulances (call_sign, registration_number, type) VALUES ($1, $1, $2) RETURNING id`,
    [callSign, type],
  );
  ambulanceIds.push(rows[0]!.id);
  return rows[0]!.id;
}

/** Inserts a booking created at `createdAt` (an ISO instant), plus an 'at_pickup' row if given. */
async function addBooking(b: {
  createdAt: string;
  priority: 'critical' | 'urgent' | 'normal';
  status: string;
  ambulanceId?: string;
  arrivedAt?: string;
}) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO bookings (patient_name, caller_phone, pickup_address, pickup_lat, pickup_lng,
                           destination_hospital, priority, status, ambulance_id, created_at)
     VALUES ('Summary Test', '+919000000000', 'Ameerpet', 17.43, 78.44, 'Test Hospital', $1, $2, $3, $4) RETURNING id`,
    [b.priority, b.status, b.ambulanceId ?? null, b.createdAt],
  );
  const id = rows[0]!.id;
  bookingIds.push(id);
  if (b.arrivedAt) {
    await pool.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, ambulance_id, changed_at)
       VALUES ($1, 'en_route', 'at_pickup', $2, $3)`,
      [id, b.ambulanceId, b.arrivedAt],
    );
  }
}

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();

  const als = await addAmbulance('TEST-SUM-ALS', 'ALS');
  const bls = await addAmbulance('TEST-SUM-BLS', 'BLS');

  // Times are in IST (+05:30). The day under test is 2001-03-15 in Hyderabad.
  await addBooking({ createdAt: '2001-03-15T09:10:00+05:30', priority: 'critical', status: 'completed', ambulanceId: als, arrivedAt: '2001-03-15T09:18:00+05:30' }); // 480 s
  await addBooking({ createdAt: '2001-03-15T09:40:00+05:30', priority: 'critical', status: 'cancelled' });
  await addBooking({ createdAt: '2001-03-15T10:05:00+05:30', priority: 'normal', status: 'completed', ambulanceId: bls, arrivedAt: '2001-03-15T10:20:00+05:30' }); // 900 s
  await addBooking({ createdAt: '2001-03-15T23:30:00+05:30', priority: 'urgent', status: 'requested' });
  // 01:30 IST on the 15th, but still the 14th in UTC: must count for the 15th.
  await addBooking({ createdAt: '2001-03-14T20:00:00Z', priority: 'normal', status: 'requested' });
  // 23:59 UTC on the 15th is already 05:29 IST on the 16th: must NOT count.
  await addBooking({ createdAt: '2001-03-15T23:59:00Z', priority: 'normal', status: 'requested' });

  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await pool.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [bookingIds]); // history cascades
  await pool.query('DELETE FROM ambulances WHERE id = ANY($1::uuid[])', [ambulanceIds]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('GET /summary/daily', () => {
  it('counts one local Hyderabad day, by status, priority and hour', async () => {
    const res = await fetch(`${baseUrl}/summary/daily?date=2001-03-15`);
    const body = await res.json();
    expect(res.status).toBe(200);

    expect(body.date).toBe('2001-03-15');
    expect(body.from).toBe('2001-03-14T18:30:00.000Z'); // local midnight
    expect(body.to).toBe('2001-03-15T18:30:00.000Z'); // a past day ends at the next midnight

    expect(body.totals).toEqual({ bookings: 5, active: 2, completed: 2, cancelled: 1 });
    expect(body.byStatus).toEqual({
      requested: 2, assigned: 0, en_route: 0, at_pickup: 0, to_hospital: 0, completed: 2, cancelled: 1,
    });

    expect(body.pickup).toEqual({
      trips: 2,
      avgSeconds: 690,
      byPriority: [
        { priority: 'critical', trips: 1, avgSeconds: 480 },
        { priority: 'urgent', trips: 0, avgSeconds: null },
        { priority: 'normal', trips: 1, avgSeconds: 900 },
      ],
    });
    // The cancelled critical booking never had an ambulance, so it isn't counted.
    expect(body.critical).toEqual({ assigned: 1, withAls: 1 });

    expect(body.perHour).toHaveLength(24);
    expect(body.perHour[1]).toBe(1);
    expect(body.perHour[9]).toBe(2);
    expect(body.perHour[10]).toBe(1);
    expect(body.perHour[23]).toBe(1);
    expect(body.perHour.reduce((a: number, b: number) => a + b, 0)).toBe(5);
  });

  it('returns zeros and no hours for a day that has not started', async () => {
    const res = await fetch(`${baseUrl}/summary/daily?date=2999-01-01`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.totals).toEqual({ bookings: 0, active: 0, completed: 0, cancelled: 0 });
    expect(body.pickup.avgSeconds).toBeNull();
    expect(body.perHour).toEqual([]);
  });

  it('defaults to today in Hyderabad', async () => {
    const res = await fetch(`${baseUrl}/summary/daily`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.date).toBe(todayLocal());
    expect(body.perHour.length).toBeGreaterThan(0);
    expect(body.perHour.length).toBeLessThanOrEqual(24);
  });

  it.each(['13-12-2026', '2026-02-30', 'yesterday'])('rejects date=%s with a 400', async (date) => {
    const res = await fetch(`${baseUrl}/summary/daily?date=${date}`);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.code).toBe('validation_error');
    expect(body.error.details[0].field).toBe('date');
  });
});

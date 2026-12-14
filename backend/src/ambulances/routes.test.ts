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
let freeId: string;
let busyId: string;
let offDutyId: string;
let bookingId: string;

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();

  // Own test ambulances, so the test doesn't depend on (or change) the seed data.
  const insert = (callSign: string, onDuty: boolean) =>
    pool
      .query<{ id: string }>(
        `INSERT INTO ambulances (call_sign, registration_number, type, is_on_duty)
         VALUES ($1, $1, 'BLS', $2) RETURNING id`,
        [callSign, onDuty],
      )
      .then((r) => r.rows[0]!.id);
  freeId = await insert('TEST-AMB-FREE', true);
  busyId = await insert('TEST-AMB-BUSY', true);
  offDutyId = await insert('TEST-AMB-OFF', false);

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO bookings (patient_name, caller_phone, pickup_address, pickup_lat, pickup_lng,
                           destination_hospital, status, ambulance_id)
     VALUES ('Test Patient', '+919000000000', 'Ameerpet', 17.43, 78.44, 'Test Hospital', 'en_route', $1) RETURNING id`,
    [busyId],
  );
  bookingId = rows[0]!.id;

  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  await pool.query('DELETE FROM ambulances WHERE id = ANY($1::uuid[])', [[freeId, busyId, offDutyId]]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('GET /ambulances', () => {
  it('lists ambulances sorted by call sign, with availability derived from bookings', async () => {
    const res = await fetch(`${baseUrl}/ambulances`);
    const { items } = await res.json();
    expect(res.status).toBe(200);

    const callSigns = items.map((a: { callSign: string }) => a.callSign);
    expect(callSigns).toEqual([...callSigns].sort());

    const byId = new Map(items.map((a: { id: string }) => [a.id, a]));
    expect(byId.get(freeId)).toMatchObject({ isOnDuty: true, activeBookingId: null, status: 'available' });
    expect(byId.get(busyId)).toMatchObject({ isOnDuty: true, activeBookingId: bookingId, status: 'busy' });
    expect(byId.get(offDutyId)).toMatchObject({ isOnDuty: false, activeBookingId: null, status: 'busy' });
  });

  it('lists each ambulance once', async () => {
    const { items } = await (await fetch(`${baseUrl}/ambulances`)).json();
    const ids = items.map((a: { id: string }) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// Integration test: real Express app + real Postgres (`docker compose up -d db`).
// Calls the API over HTTP with Node's built-in fetch, so no extra test library is needed.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { runMigrations } from '../db/migrations.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const createdIds: string[] = [];
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();
  server = createApp({ pool }).listen(0); // port 0 = any free port
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  // History rows go too: booking_status_history has ON DELETE CASCADE.
  await pool.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [createdIds]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

const validBody = {
  patientName: 'Ravi Kumar',
  callerPhone: '+919876543210',
  pickupAddress: 'Road No. 12, Banjara Hills',
  pickupLat: 17.4156,
  pickupLng: 78.4347,
};

async function post(body: unknown, rawBody?: string) {
  const res = await fetch(`${baseUrl}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody ?? JSON.stringify(body),
  });
  const json = await res.json();
  if (res.status === 201) createdIds.push(json.id);
  return { res, json };
}

describe('POST /bookings', () => {
  it('creates a pending booking with its first history entry', async () => {
    const { res, json } = await post({ ...validBody, notes: '  Chest pain  ' });

    expect(res.status).toBe(201);
    expect(res.headers.get('location')).toBe(`/bookings/${json.id}`);
    expect(json).toMatchObject({
      ...validBody,
      notes: 'Chest pain', // trimmed by the schema
      requestedType: 'BLS', // default
      status: 'pending',
      ambulanceId: null,
    });
    expect(json.history).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'pending', ambulanceId: null, note: null }),
    ]);
  });

  it('returns 400 with every invalid field listed', async () => {
    const { res, json } = await post({ ...validBody, patientName: '   ', callerPhone: '12', pickupLat: 28.61 });

    expect(res.status).toBe(400);
    expect(json.error.code).toBe('validation_error');
    expect(json.error.details).toEqual(
      expect.arrayContaining([
        { field: 'patientName', message: 'patientName is required' },
        { field: 'callerPhone', message: 'callerPhone must be 10-15 digits, optionally starting with +' },
        { field: 'pickupLat', message: 'pickupLat must be inside Hyderabad' },
      ]),
    );
  });

  it('returns 400 for missing fields', async () => {
    const { res, json } = await post({});
    expect(res.status).toBe(400);
    expect(json.error.details.map((d: { field: string }) => d.field)).toEqual(
      expect.arrayContaining(['patientName', 'callerPhone', 'pickupAddress', 'pickupLat', 'pickupLng']),
    );
  });

  it('rejects fields the client must not set, like status', async () => {
    const { res, json } = await post({ ...validBody, status: 'completed' });
    expect(res.status).toBe(400);
    expect(json.error.code).toBe('validation_error');
  });

  it('returns 400 invalid_json for a malformed body', async () => {
    const { res, json } = await post(undefined, '{"patientName": ');
    expect(res.status).toBe(400);
    expect(json.error).toEqual({ code: 'invalid_json', message: 'Request body is not valid JSON' });
  });
});

describe('GET /bookings/:id', () => {
  it('returns the booking with its status history', async () => {
    const { json: created } = await post({ ...validBody, requestedType: 'ALS' });

    const res = await fetch(`${baseUrl}/bookings/${created.id}`);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ id: created.id, requestedType: 'ALS', status: 'pending' });
    expect(json.history).toHaveLength(1);
    expect(json.history[0]).toMatchObject({ fromStatus: null, toStatus: 'pending' });
  });

  it('returns 404 for an unknown id', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const res = await fetch(`${baseUrl}/bookings/${id}`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toEqual({ code: 'booking_not_found', message: `No booking with id ${id}` });
  });

  it('returns 400 for an id that is not a UUID', async () => {
    const res = await fetch(`${baseUrl}/bookings/not-a-uuid`);
    expect(res.status).toBe(400);
    expect((await res.json()).error.details).toEqual([{ field: 'id', message: 'id must be a valid UUID' }]);
  });
});

describe('unknown routes', () => {
  it('return a JSON 404', async () => {
    const res = await fetch(`${baseUrl}/nope`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toEqual({ code: 'not_found', message: 'No route for GET /nope' });
  });
});

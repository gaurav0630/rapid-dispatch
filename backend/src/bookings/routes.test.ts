// Integration test: real Express app + real Postgres (`docker compose up -d db`).
// Calls the API over HTTP with Node's built-in fetch, so no extra test library is needed.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';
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
  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0); // port 0 = any free port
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
  destinationHospital: 'Osmania General Hospital',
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
  it('creates a requested booking with its first history entry', async () => {
    const { res, json } = await post({ ...validBody, notes: '  Chest pain  ' });

    expect(res.status).toBe(201);
    expect(res.headers.get('location')).toBe(`/bookings/${json.id}`);
    expect(json).toMatchObject({
      ...validBody,
      notes: 'Chest pain', // trimmed by the schema
      requestedType: 'BLS', // default
      priority: 'normal', // default
      status: 'requested',
      ambulanceId: null,
    });
    expect(json.history).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'requested', ambulanceId: null, note: null }),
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
      expect.arrayContaining(['patientName', 'callerPhone', 'pickupAddress', 'pickupLat', 'pickupLng', 'destinationHospital']),
    );
  });

  it('requires a non-blank destination hospital and returns it', async () => {
    const blank = await post({ ...validBody, destinationHospital: '  ' });
    expect(blank.res.status).toBe(400);
    expect(blank.json.error.details).toEqual([
      { field: 'destinationHospital', message: 'destinationHospital is required' },
    ]);

    const ok = await post(validBody);
    expect(ok.res.status).toBe(201);
    expect(ok.json.destinationHospital).toBe('Osmania General Hospital');
  });

  it("rejects the old priority name 'high' (it is 'urgent' now)", async () => {
    const { res, json } = await post({ ...validBody, priority: 'high' });
    expect(res.status).toBe(400);
    expect(json.error.details[0].field).toBe('priority');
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

describe('GET /bookings', () => {
  // Other tests (and your own dev data) share this database, so these tests check
  // properties of the results rather than exact lists.
  type Item = { id: string; status: string; priority: string; createdAt: string };
  const rank = { critical: 0, urgent: 1, normal: 2 } as Record<string, number>;
  let ids: Record<'critical' | 'urgent' | 'normal', string>;

  async function list(query: string) {
    const res = await fetch(`${baseUrl}/bookings${query}`);
    return { res, json: await res.json() };
  }

  beforeAll(async () => {
    ids = {
      normal: (await post({ ...validBody, priority: 'normal' })).json.id,
      critical: (await post({ ...validBody, priority: 'critical' })).json.id,
      urgent: (await post({ ...validBody, priority: 'urgent' })).json.id,
    };
  });

  it('returns a page with defaults limit=20, offset=0', async () => {
    const { res, json } = await list('');
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ limit: 20, offset: 0 });
    expect(json.items.length).toBeLessThanOrEqual(20);
    expect(json.total).toBeGreaterThanOrEqual(3);
  });

  it('filters by priority', async () => {
    const { json } = await list('?priority=critical&limit=100');
    const items: Item[] = json.items;
    expect(items.every((b) => b.priority === 'critical')).toBe(true);
    expect(items.map((b) => b.id)).toContain(ids.critical);
    expect(items.map((b) => b.id)).not.toContain(ids.normal);
  });

  it('filters by several statuses and priorities (comma list or repeated key)', async () => {
    const { json } = await list('?status=requested,assigned&priority=critical&priority=urgent&limit=100');
    const items: Item[] = json.items;
    expect(items.every((b) => ['requested', 'assigned'].includes(b.status))).toBe(true);
    expect(items.every((b) => ['critical', 'urgent'].includes(b.priority))).toBe(true);
    expect(items.map((b) => b.id)).toEqual(expect.arrayContaining([ids.critical, ids.urgent]));
  });

  it('sorts most urgent first, then oldest first', async () => {
    const { json } = await list('?status=requested&limit=100');
    const items: Item[] = json.items;
    for (let i = 1; i < items.length; i++) {
      const [a, b] = [items[i - 1]!, items[i]!];
      const ok = rank[a.priority]! < rank[b.priority]! ||
        (a.priority === b.priority && a.createdAt <= b.createdAt);
      expect(ok).toBe(true);
    }
  });

  it('paginates without repeating rows', async () => {
    const first = (await list('?status=requested&limit=2&offset=0')).json;
    const second = (await list('?status=requested&limit=2&offset=2')).json;
    expect(first.items).toHaveLength(2);
    expect(second.total).toBe(first.total);
    const firstIds = first.items.map((b: Item) => b.id);
    expect(second.items.some((b: Item) => firstIds.includes(b.id))).toBe(false);
  });

  it.each([
    ['?status=lost', 'status.0'], // index of the bad value in the list,
    ['?priority=high', 'priority.0'],
    ['?limit=0', 'limit'],
    ['?limit=101', 'limit'],
    ['?offset=-1', 'offset'],
    ['?limit=abc', 'limit'],
    ['?stauts=pending', '(body)'], // typo'd key: rejected, not ignored
  ])('returns 400 for %s', async (query, field) => {
    const { res, json } = await list(query);
    expect(res.status).toBe(400);
    expect(json.error.code).toBe('validation_error');
    expect(json.error.details[0].field).toBe(field);
  });

  it('treats SQL in a filter as plain data', async () => {
    const { res } = await list(`?status=${encodeURIComponent("pending'; DROP TABLE bookings; --")}`);
    expect(res.status).toBe(400); // not a valid status, and never reaches SQL as text
    expect((await list('?limit=1')).res.status).toBe(200); // table still there
  });
});

describe('GET /bookings/:id', () => {
  it('returns the booking with its status history', async () => {
    const { json: created } = await post({ ...validBody, requestedType: 'ALS' });

    const res = await fetch(`${baseUrl}/bookings/${created.id}`);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ id: created.id, requestedType: 'ALS', status: 'requested' });
    expect(json.history).toHaveLength(1);
    expect(json.history[0]).toMatchObject({ fromStatus: null, toStatus: 'requested' });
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

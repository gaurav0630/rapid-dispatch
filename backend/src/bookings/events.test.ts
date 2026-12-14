// Integration test: which booking changes publish an event, and what happens if publishing fails.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { runMigrations } from '../db/migrations.js';
import type { DispatchEvent, Queue } from '../queue/queue.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });

// Records what is published. `failing` makes publish throw, like an unreachable SQS.
class RecordingQueue implements Queue {
  published: DispatchEvent[] = [];
  failing = false;
  async publish(event: DispatchEvent) {
    if (this.failing) throw new Error('SQS unreachable');
    this.published.push(event);
  }
  subscribe() {
    return async () => {};
  }
}

const queue = new RecordingQueue();
let server: Server;
let baseUrl: string;
let ambulanceId: string;
const bookingIds: string[] = [];

beforeAll(async () => {
  const client = await pool.connect();
  await runMigrations(client);
  client.release();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ambulances (call_sign, registration_number, type) VALUES ('TEST-EVENTS', 'TEST-EVENTS', 'ALS') RETURNING id`,
  );
  ambulanceId = rows[0]!.id;
  server = createApp({ pool, queue }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await pool.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [bookingIds]);
  await pool.query('DELETE FROM ambulances WHERE id = $1', [ambulanceId]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

beforeEach(() => {
  queue.published = [];
  queue.failing = false;
});

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

async function newBooking(): Promise<string> {
  const { json } = await call('POST', '/bookings', {
    patientName: 'Events Test',
    callerPhone: '+919876543210',
    pickupAddress: 'Road No. 12, Banjara Hills',
    pickupLat: 17.4156,
    pickupLng: 78.4347,
    destinationHospital: 'Test Hospital',
  });
  bookingIds.push(json.id);
  return json.id;
}

const assign = (id: string) => call('POST', `/bookings/${id}/assign`, { ambulanceId });
const setStatus = (id: string, status: string, note?: string) => call('PATCH', `/bookings/${id}/status`, { status, note });

describe('publishing booking events', () => {
  it('assign publishes booking.assigned with what the SMS needs', async () => {
    const id = await newBooking();
    await assign(id);

    expect(queue.published).toEqual([
      {
        type: 'booking.assigned',
        bookingId: id,
        callerPhone: '+919876543210',
        patientName: 'Events Test',
        pickupAddress: 'Road No. 12, Banjara Hills',
        ambulanceCallSign: 'TEST-EVENTS',
        etaMinutes: null, // TEST-EVENTS has no reported location, so no ETA
        occurredAt: expect.any(String),
      },
    ]);
    await setStatus(id, 'cancelled', 'Test cleanup');
  });

  it('completing publishes booking.completed; en_route, at_pickup and to_hospital publish nothing', async () => {
    const id = await newBooking();
    await assign(id);
    queue.published = [];

    await setStatus(id, 'en_route');
    await setStatus(id, 'at_pickup');
    await setStatus(id, 'to_hospital');
    expect(queue.published).toEqual([]);

    await setStatus(id, 'completed');
    expect(queue.published).toEqual([
      expect.objectContaining({ type: 'booking.completed', bookingId: id, ambulanceCallSign: 'TEST-EVENTS' }),
    ]);
  });

  it('creating or cancelling a booking publishes nothing', async () => {
    const id = await newBooking();
    await setStatus(id, 'cancelled', 'Duplicate call');
    expect(queue.published).toEqual([]);
  });

  it('a rejected change (409) publishes nothing: no SMS for something that did not happen', async () => {
    const id = await newBooking();
    expect((await setStatus(id, 'completed')).status).toBe(409);
    await setStatus(id, 'cancelled', 'Test cleanup');
    expect((await assign(id)).status).toBe(409);
    expect(queue.published).toEqual([]);
  });

  it('if publishing fails, the request still succeeds and the change is kept (the SMS is lost)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    queue.failing = true;
    const id = await newBooking();

    const { status, json } = await assign(id);

    expect(status).toBe(200);
    expect(json.status).toBe('assigned');
    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining(`failed to publish booking.assigned for booking ${id}`),
      expect.any(Error),
    );
    errors.mockRestore();
    await setStatus(id, 'cancelled', 'Test cleanup');
  });
});

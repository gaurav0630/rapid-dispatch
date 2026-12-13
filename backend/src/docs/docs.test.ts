import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryQueue } from '../queue/inMemoryQueue.js';

// No database needed: pg.Pool only connects when a query runs, and these routes don't query.
const pool = new pg.Pool();
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createApp({ pool, queue: new InMemoryQueue() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('API docs', () => {
  it('serves the OpenAPI spec with every route', async () => {
    const res = await fetch(`${baseUrl}/openapi.json`);
    const spec = await res.json();
    expect(res.status).toBe(200);
    expect(Object.keys(spec.paths)).toEqual(['/health', '/bookings', '/bookings/{id}', '/bookings/{id}/assign', '/bookings/{id}/status', '/ambulances', '/summary/daily']);
  });

  it('serves the Swagger UI page', async () => {
    const res = await fetch(`${baseUrl}/docs/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('swagger-ui');
  });
});

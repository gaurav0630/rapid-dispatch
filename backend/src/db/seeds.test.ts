// Integration test: needs Postgres running (`docker compose up -d db`).
// Runs inside a transaction that is rolled back, so no data is left behind.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config.js';
import { runMigrations } from './migrations.js';
import { SEED_AMBULANCES, seedAmbulances } from './seeds.js';

const client = new pg.Client({ connectionString: config.databaseUrl });

beforeAll(async () => {
  await client.connect();
  await runMigrations(client);
  await client.query('BEGIN');
});
afterAll(async () => {
  await client.query('ROLLBACK');
  await client.end();
});

describe('seedAmbulances', () => {
  it('has 12 ambulances with a BLS/ALS mix', () => {
    expect(SEED_AMBULANCES).toHaveLength(12);
    expect(SEED_AMBULANCES.some((a) => a.type === 'ALS')).toBe(true);
    expect(SEED_AMBULANCES.some((a) => a.type === 'BLS')).toBe(true);
  });

  it('does not duplicate rows when run twice', async () => {
    await seedAmbulances(client); // may insert 0 if the dev DB is already seeded
    expect(await seedAmbulances(client)).toBe(0);

    const { rows } = await client.query<{ count: string }>(
      'SELECT count(*) FROM ambulances WHERE call_sign = ANY($1)',
      [SEED_AMBULANCES.map((a) => a.callSign)],
    );
    expect(Number(rows[0]!.count)).toBe(12);
  });
});

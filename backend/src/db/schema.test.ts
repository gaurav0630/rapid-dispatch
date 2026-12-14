// Integration test: needs Postgres running (`docker compose up -d db`).
// Everything runs inside one transaction that is rolled back, so no data is left behind.
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { config } from '../config.js';
import { runMigrations } from './migrations.js';
import { ACTIVE_STATUSES, BOOKING_STATUSES } from '../domain/bookingStatus.js';
import { BOOKING_PRIORITIES } from '../bookings/schemas.js';

const client = new pg.Client({ connectionString: config.databaseUrl });

beforeAll(async () => {
  await client.connect();
  await runMigrations(client);
});
afterAll(() => client.end());
beforeEach(() => client.query('BEGIN'));
afterEach(() => client.query('ROLLBACK'));

async function createAmbulance(): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO ambulances (call_sign, registration_number, type)
     VALUES ('TEST-01', 'TS00TEST01', 'ALS') RETURNING id`,
  );
  return rows[0]!.id;
}

function insertBooking(status: string, ambulanceId: string | null) {
  return client.query(
    `INSERT INTO bookings (patient_name, caller_phone, pickup_address, pickup_lat, pickup_lng,
                           destination_hospital, status, ambulance_id)
     VALUES ('Test Patient', '+919000000000', 'Banjara Hills', 17.41, 78.44, 'Test Hospital', $1, $2)`,
    [status, ambulanceId],
  );
}

// Runs a statement that should fail, inside a savepoint so the outer transaction stays usable.
async function expectPgError(run: () => Promise<unknown>, code: string) {
  await client.query('SAVEPOINT s');
  await expect(run()).rejects.toMatchObject({ code });
  await client.query('ROLLBACK TO SAVEPOINT s');
}

describe('migrations', () => {
  it('are idempotent: a second run applies nothing', async () => {
    await client.query('ROLLBACK'); // runMigrations manages its own transactions
    expect(await runMigrations(client)).toEqual([]);
    await client.query('BEGIN');
  });
});

describe('booking_status enum', () => {
  it('matches BOOKING_STATUSES in the domain code, in order', async () => {
    const { rows } = await client.query<{ value: string }>(
      'SELECT unnest(enum_range(NULL::booking_status))::text AS value',
    );
    expect(rows.map((r) => r.value)).toEqual([...BOOKING_STATUSES]);
  });
});

describe('booking_priority enum', () => {
  it('matches BOOKING_PRIORITIES, in order (order drives ORDER BY priority)', async () => {
    const { rows } = await client.query<{ value: string }>(
      'SELECT unnest(enum_range(NULL::booking_priority))::text AS value',
    );
    expect(rows.map((r) => r.value)).toEqual([...BOOKING_PRIORITIES]);
  });
});

describe('one active booking per ambulance', () => {
  it('rejects a second active booking for the same ambulance', async () => {
    const ambulanceId = await createAmbulance();
    await insertBooking('assigned', ambulanceId);
    await expectPgError(() => insertBooking('en_route', ambulanceId), '23505'); // unique_violation
  });

  it('allows a new active booking once the previous one is closed', async () => {
    const ambulanceId = await createAmbulance();
    await insertBooking('completed', ambulanceId);
    await insertBooking('cancelled', ambulanceId);
    await expect(insertBooking('assigned', ambulanceId)).resolves.toBeDefined();
  });
});

describe('booking status vs ambulance check', () => {
  it('rejects an assigned booking without an ambulance', async () => {
    await expectPgError(() => insertBooking('assigned', null), '23514'); // check_violation
  });

  it('rejects a requested booking that already has an ambulance', async () => {
    const ambulanceId = await createAmbulance();
    await expectPgError(() => insertBooking('requested', ambulanceId), '23514');
  });

  it('rejects a to_hospital booking without an ambulance', async () => {
    await expectPgError(() => insertBooking('to_hospital', null), '23514');
  });
});

describe('active statuses', () => {
  it.each([...ACTIVE_STATUSES])('%s holds the ambulance (unique index blocks a second active booking)', async (status) => {
    const ambulanceId = await createAmbulance();
    await insertBooking(status, ambulanceId);
    await expectPgError(() => insertBooking('assigned', ambulanceId), '23505');
  });

  it('destination_hospital is required', async () => {
    await expectPgError(
      () =>
        client.query(
          `INSERT INTO bookings (patient_name, caller_phone, pickup_address, pickup_lat, pickup_lng)
           VALUES ('Test Patient', '+919000000000', 'Banjara Hills', 17.41, 78.44)`,
        ),
      '23502', // not_null_violation
    );
  });
});

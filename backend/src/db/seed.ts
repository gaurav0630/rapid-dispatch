// CLI entry for `npm run seed`. Run `npm run migrate` first.
import pg from 'pg';
import { config } from '../config.js';
import { SEED_AMBULANCES, seedAmbulances } from './seeds.js';

const client = new pg.Client({ connectionString: config.databaseUrl });

try {
  await client.connect();
  await client.query('BEGIN'); // all 12 or none
  const inserted = await seedAmbulances(client);
  await client.query('COMMIT');
  const skipped = SEED_AMBULANCES.length - inserted;
  console.log(`Seeded ambulances: ${inserted} inserted, ${skipped} already present.`);
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}

// CLI entry for `npm run migrate`.
import pg from 'pg';
import { config } from '../config.js';
import { runMigrations } from './migrations.js';

const client = new pg.Client({ connectionString: config.databaseUrl });

try {
  await client.connect();
  const applied = await runMigrations(client);
  console.log(
    applied.length === 0
      ? 'Database is up to date.'
      : `Applied ${applied.length} migration(s):\n  ${applied.join('\n  ')}`,
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}

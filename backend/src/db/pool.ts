import pg from 'pg';
import { config } from '../config.js';

// One pool per process. Routes borrow a connection per query instead of opening their own.
export function createPool(): pg.Pool {
  return new pg.Pool({ connectionString: config.databaseUrl });
}

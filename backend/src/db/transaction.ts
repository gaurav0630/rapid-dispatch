import type { Pool, PoolClient } from 'pg';

/** Anything that can run a query: the pool itself, or one connection inside a transaction. */
export type Db = Pool | PoolClient;

/**
 * Runs `work` inside BEGIN/COMMIT on one pooled connection. Any error rolls everything
 * back and is re-thrown. The connection always goes back to the pool, which also
 * releases every row lock the transaction took.
 */
export async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

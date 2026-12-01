import pg, { type PoolClient } from 'pg';
import { connectionConfig } from '../scripts/connection.mjs';
const globalDb = globalThis as unknown as { libraryPool?: pg.Pool };
export const db = globalDb.libraryPool ?? new pg.Pool({ ...connectionConfig(), max: 5 });
if (process.env.NODE_ENV !== 'production') globalDb.libraryPool = db;
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

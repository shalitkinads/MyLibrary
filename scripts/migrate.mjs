import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { connectionConfig } from './connection.mjs';
const client = new pg.Client(connectionConfig());
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(481928)");
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const name of (await readdir('db')).filter(n => n.endsWith('.sql')).sort()) {
    if ((await client.query('SELECT name FROM schema_migrations WHERE name=$1', [name])).rowCount) continue;
    await client.query(await readFile(`db/${name}`, 'utf8'));
    await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name]);
    console.log(`Applied ${name}`);
  }
  await client.query('COMMIT');
} catch (error) { await client.query('ROLLBACK').catch(() => {}); console.error(error); process.exitCode = 1; }
finally { await client.end(); }

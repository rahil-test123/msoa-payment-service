import pg from 'pg';
export const db = new pg.Pool({connectionTimeoutMillis: 3000, max: 12});
db.on('error', error => console.error('PostgreSQL connection lost', error.code));
export async function transaction(fn) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

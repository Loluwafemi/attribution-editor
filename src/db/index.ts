import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as typeof globalThis & {
  __avePostgresClient?: ReturnType<typeof postgres>;
};

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required when DATA_MODE=live');
  }

  const client =
    globalForDb.__avePostgresClient ??
    postgres(connectionString, {
      max: 10,
      prepare: false,
    });

  if (process.env.NODE_ENV !== 'production') {
    globalForDb.__avePostgresClient = client;
  }

  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof getDb>;

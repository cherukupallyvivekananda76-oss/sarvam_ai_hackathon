import { Pool, type QueryResultRow } from "pg";

const dbGlobal = globalThis as typeof globalThis & { __chiefPool?: Pool };

export function pool(): Pool | null {
  if (!process.env.DATABASE_URL) return null;
  if (!dbGlobal.__chiefPool) {
    dbGlobal.__chiefPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30_000 });
  }
  return dbGlobal.__chiefPool;
}

export async function query<T extends QueryResultRow>(sql: string, values: unknown[] = []): Promise<T[]> {
  const connection = pool();
  if (!connection) throw new Error("DATABASE_URL is required for connected storage");
  const result = await connection.query<T>(sql, values);
  return result.rows;
}

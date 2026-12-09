import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let _db: PostgresJsDatabase<typeof schema> | null = null;

export function getDb() {
  if (_db) return _db;
  const url = process.env.DATABASE_URL;
  if (!url) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[db] DATABASE_URL not set — DB-backed pages will be empty.");
    }
    return null;
  }
  const client = postgres(url, {
    prepare: false,
    max: 1, // serverless: 1 conexão por instância — pooler aguenta o restante
    idle_timeout: 20,
    connect_timeout: 10,
  });
  _db = drizzle(client, { schema });
  return _db;
}

// For places that absolutely need a DB (eg. write paths)
export function requireDb() {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL not configured");
  return db;
}

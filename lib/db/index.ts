import "server-only";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";

/**
 * Neon connection for OUR cache ("the fridge"). Node runtime only.
 *
 * Created on first use, so the app builds without DATABASE_URL.
 */
let _db: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (_db) return _db;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set (see .env.example).");
  }
  _db = drizzle(neon(url), { schema });
  return _db;
}

export { schema };

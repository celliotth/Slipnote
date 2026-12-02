import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/** SQLite for the single-container install, Postgres for the compose install. */
export function usingSqlite(): boolean {
  return process.env.SLIPNOTE_DB === "sqlite" || (process.env.DATABASE_URL ?? "").startsWith("file:");
}

/**
 * Prisma 7 talks to the database through a driver adapter chosen here from the environment, so the same
 * app code runs on either database. The SQLite adapter (a native module) is only loaded when SQLite is used,
 * so a Postgres install never needs it.
 */
export function createPrismaClient(): PrismaClient {
  const log: ("error" | "warn")[] = process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"];
  const url = process.env.DATABASE_URL ?? "";
  if (usingSqlite()) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3") as typeof import("@prisma/adapter-better-sqlite3");
    return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: url || "file:./slipnote.db" }), log });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }), log });
}

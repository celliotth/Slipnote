import { defineConfig } from "prisma/config";

/**
 * Prisma 7 keeps the database address here, not in the schema.
 * Postgres (compose) uses prisma/schema.prisma; the single container uses prisma/schema.sqlite.prisma
 * (pass --schema=...). Both read the address from DATABASE_URL.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // `prisma generate` does not connect, so a placeholder lets it run when no database is configured yet.
    url: process.env.DATABASE_URL ?? "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
});

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../generated/prisma/client";

export const DEFAULT_DATABASE_URL = "file:./prisma/dev.db";

/**
 * Dedicated variable so an ambient Postgres DATABASE_URL from another project
 * on the same machine cannot hijack this SQLite database.
 */
export function resolveDatabaseUrl(): string {
  return process.env["TABLETURN_DATABASE_URL"] ?? DEFAULT_DATABASE_URL;
}

export function createPrismaClient(
  databaseUrl: string = resolveDatabaseUrl()
): PrismaClient {
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  return new PrismaClient({ adapter });
}

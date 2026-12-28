import { defineConfig } from "prisma/config";

// Dedicated variable so an ambient Postgres DATABASE_URL (e.g. from another
// project on the same machine) cannot hijack this SQLite database.
const databaseUrl =
  process.env["TABLETURN_DATABASE_URL"] ?? "file:./prisma/dev.db";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: databaseUrl,
  },
});

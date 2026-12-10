import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import postgres from "postgres";

dotenv.config({ path: ".env" });
dotenv.config({ path: ".env.local" });

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;

if (!connectionString) {
  console.error("Missing DIRECT_URL or DATABASE_URL in .env/.env.local");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.join(here, "sql", "015_reconcile_auth_profile_schema.sql");
const migrationSql = await fs.readFile(migrationPath, "utf8");
const sql = postgres(connectionString, { max: 1, prepare: false });

try {
  await sql.begin(async (transaction) => {
    await transaction.unsafe(migrationSql);
  });
  console.log("Auth/profile schema repair applied successfully.");
} finally {
  await sql.end({ timeout: 5 });
}

import { readFileSync } from "fs";
import { config } from "dotenv";
import postgres from "postgres";

config();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Задайте DATABASE_URL");
  const sql = postgres(url, { max: 1 });
  const file = readFileSync(new URL("../../drizzle/0000_init.sql", import.meta.url), "utf8");
  await sql.unsafe(file);
  await sql.end();
  console.log("Миграция применена");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { seed, seedIfEmpty } from "../web/lib/seed";
import { sql } from "../web/lib/db";

// `tsx db/seed.ts` = full reseed; `tsx db/seed.ts --if-empty` = container start.
async function main() {
  if (process.argv.includes("--if-empty")) await seedIfEmpty();
  else await seed();
  const [{ n }] = await sql`select count(*)::int as n from products`;
  console.log(`seed ok: ${n} products`);
  await sql.end();
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

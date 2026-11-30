import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://kirana:kirana@localhost:5432/kirana";

// Local/compose hosts speak plain TCP; anything else (Neon) needs TLS.
const local = /@(localhost|127\.0\.0\.1|postgres)(:|\/|$)/.test(url);
const tls = /sslmode=require/.test(url) || !local;

const g = globalThis as unknown as { __sql?: postgres.Sql };
export const sql =
  g.__sql ??
  (g.__sql = postgres(url, {
    max: 3, // serverless friendly
    ssl: tls ? "require" : false,
    prepare: false, // Neon pooler (pgbouncer) has no prepared statements
    idle_timeout: 20,
    onnotice: () => {},
  }));

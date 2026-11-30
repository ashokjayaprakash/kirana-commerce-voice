import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://kirana:kirana@localhost:5432/kirana";

const g = globalThis as unknown as { __sql?: postgres.Sql };
export const sql = g.__sql ?? (g.__sql = postgres(url, { max: 5, onnotice: () => {} }));

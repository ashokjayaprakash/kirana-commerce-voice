import { sql } from "../db";

export type Settings = {
  limit: number;
  periodDays: number;
  approvalAbove: number;
  distributors: string[];
  reorderDays: number;
  maxRounds: number;
  openingDiscountPct: number;
  trendBandPct: number;
};

async function row(key: string) {
  const [r] = await sql`select value from settings where key = ${key}`;
  return (r?.value ?? {}) as any;
}

export async function getSettings(): Promise<Settings> {
  const m = await row("mandate");
  const n = await row("negotiation");
  const rd = await row("reorderDays");
  const tb = await row("trendBandPct");
  return {
    limit: Number(m.weeklyLimit ?? 15000),
    periodDays: Number(m.periodDays ?? 7),
    approvalAbove: Number(m.approvalAbove ?? 5000),
    distributors: m.distributors ?? ["sri-balaji", "chennai-wholesale"],
    reorderDays: Number(typeof rd === "number" ? rd : 15),
    maxRounds: Number(n.maxRounds ?? 3),
    openingDiscountPct: Number(n.openingDiscountPct ?? 4),
    trendBandPct: Number(typeof tb === "number" ? tb : 2),
  };
}

export async function saveSettings(p: Partial<Settings>) {
  const cur = await getSettings();
  const s = { ...cur, ...p };
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const put = (key: string, value: unknown) =>
    sql`insert into settings (key, value) values (${key}, ${sql.json(value as any)})
      on conflict (key) do update set value = excluded.value`;
  await put("mandate", {
    weeklyLimit: num(s.limit, cur.limit),
    periodDays: num(s.periodDays, cur.periodDays),
    approvalAbove: num(s.approvalAbove, cur.approvalAbove),
    distributors: Array.isArray(s.distributors) ? s.distributors : cur.distributors,
  });
  await put("reorderDays", num(s.reorderDays, cur.reorderDays));
  await put("trendBandPct", num(s.trendBandPct, cur.trendBandPct));
  await put("negotiation", {
    maxRounds: num(s.maxRounds, cur.maxRounds),
    openingDiscountPct: num(s.openingDiscountPct, cur.openingDiscountPct),
  });
  return getSettings();
}

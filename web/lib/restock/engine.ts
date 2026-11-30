import { missedCounts } from "../missed";
import { sql } from "../db";
import { a2aSend } from "./a2a";
import { daysLeft, decide, decideUpsell, priceTrend, type Offer } from "./decide";
import { distributors, getDistributor, merchantAgent } from "./distributors";
import { getSettings, type Settings } from "./settings";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Spend already committed (placed + pending) in the mandate period. */
export async function spentInPeriod(periodDays: number) {
  const [r] = await sql`select coalesce(sum(total), 0)::float as used from purchase_orders
    where status in ('placed','pending') and created_at > now() - make_interval(days => ${periodDays})`;
  return r.used as number;
}

async function candidates(s: Settings) {
  const rows = await sql`select * from products`;
  const missed = await missedCounts();
  const ds = s.distributors.map(getDistributor).filter(Boolean) as typeof distributors;
  return rows
    .map((p: any) => ({
      sku: p.sku as string,
      title: p.title as string,
      stock: Number(p.stock),
      avg: Number(p.avg_daily_sales),
      qty: Number(p.reorder_qty),
      prices: (p.purchase_prices as number[]) ?? [],
      lost: missed.get(p.sku) ?? 0,
    }))
    .filter((p) => ds.some((d) => d.items[p.sku]) && (daysLeft(p.stock, p.avg) < s.reorderDays || p.lost > 0))
    .map((p) => ({ ...p, left: daysLeft(p.stock, p.avg), trend: priceTrend(p.prices, s.trendBandPct) }));
}

/** Bargain one item with one distributor over A2A: open below list, meet in the middle, stop at maxRounds. */
async function bargain(base: string, runId: number, distId: string, sku: string, qty: number, list: number, s: Settings) {
  let current = list;
  let ask = Math.round(list * (1 - s.openingDiscountPct / 100));
  for (let round = 1; round <= s.maxRounds; round++) {
    const reply = await a2aSend(base, distId, { type: "counter_offer", runId, sku, qty, askPrice: ask, currentPrice: current });
    current = Number(reply.price);
    if (reply.accepted) return { price: current, rounds: round };
    ask = Math.round((ask + current) / 2);
  }
  return { price: current, rounds: s.maxRounds };
}

export async function startRun(base: string) {
  const s = await getSettings();
  const [run] = await sql`insert into restock_runs (status, view) values ('running', '{}') returning id`;
  const runId = run.id as number;
  const items = await candidates(s);
  const ds = s.distributors.map(getDistributor).filter(Boolean) as typeof distributors;

  // 1. quotes from every approved distributor
  const quotes: Record<string, Record<string, any>> = {}; // sku -> dist -> quote item
  const upsells: Record<string, any> = {};
  await Promise.all(
    ds.map(async (d) => {
      const asked = items.filter((i) => d.items[i.sku]).map((i) => ({ sku: i.sku, qty: i.qty }));
      const q = await a2aSend(base, d.id, { type: "quote_request", runId, items: asked });
      for (const it of q.items ?? []) if (it.available) (quotes[it.sku] ??= {})[d.id] = it;
      if (q.upsell) upsells[d.id] = q.upsell;
    }),
  );

  // 2. bargain, build offers, decide
  const offers: Record<string, Offer[]> = {};
  const decisions: any[] = [];
  // bargain every item with every distributor at once (each thread stays sequential by round)
  const bargained: Record<string, Awaited<ReturnType<typeof bargain>>> = {};
  await Promise.all(
    items.flatMap((it) =>
      ds.map(async (d) => {
        const q = quotes[it.sku]?.[d.id];
        if (q) bargained[`${it.sku}|${d.id}`] = await bargain(base, runId, d.id, it.sku, it.qty, q.listPrice, s);
      }),
    ),
  );
  for (const it of items) {
    const list: Offer[] = [];
    for (const d of ds) {
      const q = quotes[it.sku]?.[d.id];
      if (!q) continue;
      const b = bargained[`${it.sku}|${d.id}`];
      const free = q.freeQty ?? 0;
      list.push({ distributor: d.id, name: d.name, kind: "normal", price: b.price, days: q.deliveryDays, free, effective: r2((b.price * it.qty) / (it.qty + free)) });
      if (q.truckPrice) list.push({ distributor: d.id, name: d.name, kind: "truck", price: q.truckPrice, days: q.truckDays, free: 0, effective: q.truckPrice });
    }
    offers[it.sku] = list;
    const dec = decide(list, it.left, it.trend);
    decisions.push({
      sku: it.sku,
      title: it.title,
      qty: it.qty,
      stock: it.stock,
      daysLeft: Number.isFinite(it.left) ? r2(it.left) : null,
      trend: it.trend,
      lostSales: it.lost,
      offers: list,
      chosen: dec.offer,
      reason: dec.reason,
    });
  }

  // 3. upsell (bulk offer): only when stock will not last
  const upsell: any[] = [];
  for (const [distId, u] of Object.entries<any>(upsells)) {
    const [p] = await sql`select stock, avg_daily_sales from products where sku = ${u.sku}`;
    const left = p ? daysLeft(Number(p.stock), Number(p.avg_daily_sales)) : Infinity;
    const dec = decideUpsell(left, s.reorderDays);
    upsell.push({ distributor: distId, sku: u.sku, title: u.title, qty: u.qty, price: u.price, taken: dec.take, reason: dec.reason });
  }

  // 4. group into orders per distributor
  const orders: Record<string, { distributor: string; name: string; lines: any[]; total: number }> = {};
  const add = (distributor: string, name: string, line: any) => {
    const o = (orders[distributor] ??= { distributor, name, lines: [], total: 0 });
    o.lines.push(line);
    o.total = r2(o.total + line.price * line.qty);
  };
  for (const d of decisions) {
    const c = d.chosen as Offer | null;
    if (c) add(c.distributor, c.name, { sku: d.sku, title: d.title, qty: d.qty, price: c.price, free: c.free, days: c.days, truck: c.kind === "truck" });
  }
  for (const u of upsell) if (u.taken) add(u.distributor, getDistributor(u.distributor)!.name, { sku: u.sku, title: u.title, qty: u.qty, price: u.price, free: 0, days: 2 });

  const view = {
    status: "review",
    settings: s,
    decisions,
    offers,
    upsell,
    proposed: Object.values(orders),
    mandate: await mandate(s, Object.values(orders).reduce((n, o) => n + o.total, 0)),
    summary: "",
  };
  view.summary = summarize(view);
  await sql`update restock_runs set status = 'review', view = ${sql.json(view as any)} where id = ${runId}`;
  return runId;
}

export async function mandate(s: Settings, thisRun: number) {
  const used = r2(await spentInPeriod(s.periodDays));
  const total = r2(used + thisRun);
  return { limit: s.limit, periodDays: s.periodDays, used, thisRun: r2(thisRun), total, ok: total <= s.limit };
}

function summarize(v: any) {
  const m = v.mandate;
  const n = v.decisions.filter((d: any) => d.chosen).length;
  const sp = merchantAgent.speech;
  const skipped = v.upsell.filter((u: any) => !u.taken).map((u: any) => sp.skippedUpsell.replace("{item}", u.title).replace("{days}", u.reason.match(/\d+/)?.[0] ?? ""));
  return m.ok
    ? `${n} item(s), total Rs ${m.thisRun}. ${sp.total.replace("{total}", `Rs ${m.total}`).replace("{days}", String(m.periodDays))} ${skipped.join(" ")}`.trim()
    : `Total Rs ${m.total} is over your Rs ${m.limit} limit. ${sp.outsideMandate}`;
}

export async function getRun(id: number) {
  const [r] = await sql`select * from restock_runs where id = ${id}`;
  if (!r) return null;
  const orders = await sql`select id, distributor_id, status, lines, total::float as total, reason from purchase_orders where run_id = ${id} order by id`;
  const messages = await sql`select id, channel, role, text, created_at from messages where run_id = ${id} order by id`;
  return { id, createdAt: r.created_at, ...(r.view as any), orders, messages };
}

async function saveView(id: number, patch: (v: any) => void) {
  const [r] = await sql`select view from restock_runs where id = ${id}`;
  const v = r.view as any;
  patch(v);
  await sql`update restock_runs set view = ${sql.json(v)} where id = ${id}`;
}

/** Send purchase orders over A2A. alternatives=true sends the alternative proposal instead. */
export async function approve(base: string, id: number, alternatives = false) {
  const run: any = await getRun(id);
  if (!run) return null;
  const list = alternatives ? run.alternative?.orders : run.status === "review" ? run.proposed : null;
  if (!list || (alternatives && run.alternative?.sent)) return run;
  if (!(alternatives ? run.alternative.ok : run.mandate.ok)) return { ...run, error: merchantAgent.speech.outsideMandate };
  await Promise.all(
    list.map((o: any) => a2aSend(base, o.distributor, { type: "purchase_order", runId: id, lines: o.lines, total: o.total })),
  );
  await saveView(id, (v) => {
    if (alternatives) v.alternative.sent = true;
    else v.status = "ordered";
  });
  return getRun(id);
}

/** After a rejection: re-source the rejected lines from the other distributors, within the limit. */
export async function proposeAlternative(poId: number) {
  const [po] = await sql`select * from purchase_orders where id = ${poId}`;
  if (!po?.run_id) return;
  const run: any = await getRun(po.run_id);
  const orders: Record<string, any> = {};
  const lost: string[] = [];
  for (const line of po.lines as any[]) {
    const d = run.decisions.find((x: any) => x.sku === line.sku);
    const pool: Offer[] = (run.offers[line.sku] ?? []).filter((o: Offer) => o.distributor !== po.distributor_id && o.kind === "normal");
    const dec = d ? decide(pool, d.daysLeft ?? Infinity, d.trend) : { offer: null };
    if (!dec.offer) {
      lost.push(line.title);
      continue;
    }
    const o = (orders[dec.offer.distributor] ??= { distributor: dec.offer.distributor, name: dec.offer.name, lines: [], total: 0 });
    o.lines.push({ ...line, price: dec.offer.price, free: dec.offer.free, days: dec.offer.days });
    o.total = r2(o.total + dec.offer.price * line.qty);
  }
  const list = Object.values(orders);
  const total = list.reduce((n, o: any) => n + o.total, 0);
  const s: Settings = run.settings;
  const used = await spentInPeriod(s.periodDays); // rejected order no longer counts
  const ok = list.length > 0 && used + total <= s.limit;
  const supplier = getDistributor(po.distributor_id)?.name ?? po.distributor_id;
  const text = list.length
    ? `${supplier} rejected order #${poId} (${po.reason ?? "no reason"}). Alternative: ${list.map((o: any) => `${o.name} Rs ${o.total}`).join(", ")}. Spend would be Rs ${r2(used + total)} of Rs ${s.limit}${ok ? "" : " (over the limit)"}.`
    : `${supplier} rejected order #${poId}. No alternative has stock.`;
  await saveView(po.run_id, (v) => {
    v.alternative = { forPo: poId, reason: po.reason, orders: list, total: r2(total), used: r2(used), ok, sent: false, text, unavailable: lost };
  });
}

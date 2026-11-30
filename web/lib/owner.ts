// Owner mode: draft changes, answer cards, and the deterministic typed path. No LLM.
import { sql } from "./db";
import { missedCounts, missedReport } from "./missed";
import { findProduct, resolveItem } from "./resolve";
import { approve as approveRun, getRun, spentInPeriod, startRun } from "./restock/engine";
import { daysLeft } from "./restock/decide";
import { getSettings } from "./restock/settings";
import { shop } from "./shop";
import { fill, NUMBER_WORDS, tokenize } from "./words";

export type Card = {
  kind: "item" | "low" | "sales" | "missed";
  title: string;
  big: string;
  sub: string;
  tag?: string;
  tone?: "ok" | "warn" | "bad";
  rows: { label: string; value: string; tone?: "warn" | "bad" }[];
};
export type Change = {
  id: number;
  kind: "stock" | "price" | "restock";
  sku: string | null;
  title: string;
  label: string;
  detail: string;
  amount: number;
};
type Phase = "edit" | "confirm" | "saved";

const R = shop.voice.ownerReplies;
const W = shop.voice.ownerWords;
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const r1 = (n: number) => Math.round(n * 10) / 10;

async function getSetting<T>(key: string): Promise<T | null> {
  const [r] = await sql`select value from settings where key = ${key}`;
  return (r?.value as T) ?? null;
}
const putSetting = (key: string, value: unknown) =>
  sql`insert into settings (key, value) values (${key}, ${sql.json(value as any)})
    on conflict (key) do update set value = excluded.value`;

export const say = (role: "user" | "agent", text: string) =>
  sql`insert into messages (channel, role, text) values ('owner', ${role}, ${text})`;

// ---------- cards ----------

const toneOf = (stock: number, min: number) => (stock <= 0 ? "bad" : stock < min ? "warn" : "ok");

export async function saveCard(card: Card) {
  await putSetting("owner_card", card);
  return card;
}

/** A newly drafted, corrected, undone, reviewed or approved change replaces any old answer card. */
export const clearCard = () => sql`delete from settings where key = 'owner_card'`;

export function itemCard(p: any, missed = 0): Card {
  const stock = Number(p.stock);
  const min = Number(p.min_stock);
  const days = daysLeft(stock, Number(p.avg_daily_sales));
  const tone = toneOf(stock, min);
  return {
    kind: "item",
    title: p.title,
    big: stock <= 0 ? "Out of stock" : `${stock} in stock`,
    sub: `${Number.isFinite(days) ? `About ${r1(days)} days · ` : ""}${inr(Number(p.price))} each`,
    tag: tone === "bad" ? "Out of stock" : tone === "warn" ? "Running low" : "In stock",
    tone,
    rows: [
      { label: "Min stock", value: String(min) },
      { label: "Missed asks this week", value: String(missed), tone: missed > 0 ? "warn" : undefined },
    ],
  };
}

export async function lowCard(): Promise<Card> {
  const rows = await sql`select sku, title, stock, min_stock, avg_daily_sales::float as avg from products
    where stock < min_stock`;
  const missed = await missedCounts();
  const low = rows
    .map((p: any) => ({ ...p, days: daysLeft(Number(p.stock), p.avg) }))
    .sort((a: any, b: any) => (a.stock <= 0 ? 0 : 1) - (b.stock <= 0 ? 0 : 1) || a.days - b.days)
    .slice(0, 5);
  return {
    kind: "low",
    title: "Running low",
    big: `${rows.length} item${rows.length === 1 ? "" : "s"}`,
    sub: "Out of stock first, then fewest days left",
    tone: rows.length ? "warn" : "ok",
    rows: low.map((p: any) =>
      p.stock <= 0
        ? { label: p.title, value: `Out · ${missed.get(p.sku) ?? 0} asked`, tone: "bad" as const }
        : { label: p.title, value: `${p.stock} left${Number.isFinite(p.days) ? ` · ${r1(p.days)} days` : ""}`, tone: "warn" as const },
    ),
  };
}

export async function missedCard(): Promise<Card> {
  const { stocked, notStocked } = await missedReport();
  const total = stocked.reduce((s, r) => s + r.n, 0) + notStocked.reduce((s, r) => s + r.n, 0);
  return {
    kind: "missed",
    title: "Missed asks · 7 days",
    big: `${total} ask${total === 1 ? "" : "s"}`,
    sub: "Items shoppers asked for and did not get",
    tone: total ? "warn" : "ok",
    rows: [
      ...stocked.slice(0, 5).map((r) => ({ label: r.title, value: `${r.n} asked${r.out ? " · out" : ""}`, tone: r.out ? ("bad" as const) : ("warn" as const) })),
      ...notStocked.slice(0, 5).map((r) => ({ label: `${r.text} · Not stocked`, value: `${r.n} asked`, tone: "warn" as const })),
    ],
  };
}

export async function salesCard(): Promise<Card> {
  const [t] = await sql`select coalesce(sum(total), 0)::float as total, count(*)::int as n from bills
    where status = 'paid' and paid_at >= date_trunc('day', now())`;
  const top = await sql`select l.title, sum(l.qty * l.unit_price)::float as rev from bill_lines l
    join bills b on b.id = l.bill_id where b.status = 'paid' and b.paid_at >= date_trunc('day', now())
    group by l.title order by rev desc limit 3`;
  const m = { n: [...(await missedCounts()).values()].reduce((a, b) => a + b, 0) + (await missedReport()).notStocked.reduce((a, b) => a + b.n, 0) };
  return {
    kind: "sales",
    title: "Today's sales",
    big: inr(t.total),
    sub: `${t.n} bill${t.n === 1 ? "" : "s"} · average ${inr(t.n ? t.total / t.n : 0)}`,
    tone: "ok",
    rows: [
      ...top.map((r: any) => ({ label: r.title, value: inr(r.rev) })),
      { label: "Missed asks this week", value: String(m.n), tone: m.n > 0 ? ("warn" as const) : undefined },
    ],
  };
}

export async function itemCardFor(q: string): Promise<Card | null> {
  const r = await resolveItem(q);
  const m = r.matches[0];
  if (!m) return null;
  const [p] = await sql`select * from products where sku = ${m.sku}`;
  return saveCard(itemCard(p, (await missedCounts()).get(p.sku) ?? 0));
}

// ---------- changes ----------

function toChange(r: any): Change {
  if (r.kind === "stock")
    return {
      id: r.id, kind: "stock", sku: r.sku, title: r.title, amount: 0,
      label: `+${r.qty}`,
      detail: `${r.stock_before} → ${Number(r.stock_before) + Number(r.qty)} in stock`,
    };
  if (r.kind === "price")
    return {
      id: r.id, kind: "price", sku: r.sku, title: r.title, amount: 0,
      label: `${inr(r.price_before)} → ${inr(r.price_after)}`,
      detail: r.note ?? `per ${r.unit ?? "pack"}, from the next bill`,
    };
  return { id: r.id, kind: "restock", sku: null, title: r.title, label: inr(r.amount), detail: r.note ?? "", amount: Number(r.amount) };
}

const rawChanges = (status = "draft") =>
  sql`select c.*, p.unit from owner_changes c left join products p on p.sku = c.sku where c.status = ${status} order by c.id`;

export async function getPhase(): Promise<Phase> {
  return (await getSetting<Phase>("owner_phase")) ?? "edit";
}

export async function getChanges(): Promise<Change[]> {
  if ((await getPhase()) === "saved") {
    const ids = (await getSetting<number[]>("owner_saved")) ?? [];
    if (!ids.length) return [];
    return (await sql`select c.*, p.unit from owner_changes c left join products p on p.sku = c.sku
      where c.id in ${sql(ids)} order by c.id`).map(toChange);
  }
  return (await rawChanges()).map(toChange);
}

export async function getSpend() {
  const s = await getSettings();
  const [d] = await sql`select coalesce(sum(amount), 0)::float as n from owner_changes where status = 'draft' and kind = 'restock'`;
  return { draft: d.n as number, used: await spentInPeriod(s.periodDays), limit: s.limit };
}

export async function getState(since = 0) {
  const messages = await sql`select id, role, text, created_at as "createdAt" from messages
    where channel = 'owner' and id > ${since} order by id`;
  return {
    phase: await getPhase(),
    changes: await getChanges(),
    spend: await getSpend(),
    card: await getSetting<Card>("owner_card"),
    messages,
  };
}

/** A new change after "saved" starts a fresh edit round. */
async function touch() {
  if ((await getPhase()) !== "edit") await putSetting("owner_phase", "edit");
}

async function product(sku: string) {
  const [p] = await sql`select * from products where sku = ${sku}`;
  if (!p) throw new Error("unknown sku");
  return p;
}

/** Adds to the draft stock line for the sku (merges); replace=true sets the quantity instead. */
export async function addStock(sku: string, qty: number, replace = false) {
  await touch();
  await clearCard();
  const p = await product(sku);
  const [d] = await sql`select id, qty from owner_changes where status = 'draft' and kind = 'stock' and sku = ${sku}`;
  if (d) await sql`update owner_changes set qty = ${replace ? qty : Number(d.qty) + qty} where id = ${d.id}`;
  else
    await sql`insert into owner_changes (kind, sku, title, qty, stock_before) values ('stock', ${sku}, ${p.title}, ${qty}, ${p.stock})`;
  return toChange((await rawChanges()).find((r: any) => r.sku === sku && r.kind === "stock"));
}

/** Replaces any draft price line for the sku. */
export async function setPrice(sku: string, price: number, perKgNote?: string) {
  await touch();
  await clearCard();
  const p = await product(sku);
  const [old] = await sql`select price_after from owner_changes where status = 'draft' and kind = 'price' and sku = ${sku}`;
  await sql`delete from owner_changes where status = 'draft' and kind = 'price' and sku = ${sku}`;
  const note = old ? `Corrected from ${inr(old.price_after)}` : perKgNote ?? null;
  await sql`insert into owner_changes (kind, sku, title, price_before, price_after, note)
    values ('price', ${sku}, ${p.title}, ${p.price}, ${price}, ${note})`;
  return { change: toChange((await rawChanges()).find((r: any) => r.sku === sku && r.kind === "price")), corrected: !!old };
}

/** Runs the restock agents and drafts one line with the run total. Null when nothing needs ordering. */
export async function addRestock(base: string): Promise<Change | null> {
  await touch();
  await clearCard();
  const runId = await startRun(base);
  let run: any = await getRun(runId);
  for (let i = 0; i < 40 && run?.status !== "review"; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    run = await getRun(runId);
  }
  const orders: any[] = run?.proposed ?? [];
  const total = orders.reduce((n, o) => n + o.total, 0);
  if (!orders.length || total <= 0) return null;
  const items = orders.reduce((n, o) => n + o.lines.length, 0);
  await sql`delete from owner_changes where status = 'draft' and kind = 'restock'`;
  const detail = orders.map((o) => `${o.name} ${inr(o.total)}`).join(" · ");
  const [r] = await sql`insert into owner_changes (kind, title, amount, run_id, note)
    values ('restock', ${`Restock · ${items} item${items === 1 ? "" : "s"}`}, ${total}, ${runId}, ${detail}) returning id`;
  return toChange((await rawChanges()).find((c: any) => c.id === r.id));
}

/** Removes the latest draft line whose title matches the spoken item (or the last line when none is given). Returns it, or null. */
export async function undo(item?: string): Promise<Change | null> {
  await clearCard();
  const rows = await rawChanges();
  let row: any = rows[rows.length - 1];
  if (item) {
    const f = await findProduct({ item }, { anyStock: true });
    const hit = (r: any) =>
      f.kind === "one" ? r.sku === f.match.sku : f.kind === "many" ? f.matches.some((m) => m.sku === r.sku) : false;
    row = [...rows].reverse().find(hit);
  }
  if (!row) return null;
  await sql`delete from owner_changes where id = ${row.id}`;
  return toChange(row);
}

export async function review() {
  await clearCard();
  const changes = await getChanges();
  if (!changes.length) return null;
  await putSetting("owner_phase", "confirm");
  const spend = await getSpend();
  const count = `${changes.length} change${changes.length === 1 ? "" : "s"}`;
  const readBack = fill(R.review, { count, spend: inr(spend.draft) });
  return { phase: "confirm" as const, readBack, changes, spend };
}

export async function cancelReview() {
  await clearCard();
  if ((await getPhase()) === "confirm") await putSetting("owner_phase", "edit");
}

/** Applies stock and price drafts in one transaction, then approves the restock run. */
export async function approveAll(base: string): Promise<{ ok: boolean; error?: string }> {
  await clearCard();
  const drafts = await rawChanges();
  if (!drafts.length) return { ok: false, error: R.reviewEmpty };
  await sql.begin(async (tx) => {
    for (const d of drafts) {
      if (d.kind === "stock") await tx`update products set stock = stock + ${d.qty} where sku = ${d.sku}`;
      if (d.kind === "price") await tx`update products set price = ${d.price_after} where sku = ${d.sku}`;
      if (d.kind !== "restock") await tx`update owner_changes set status = 'applied' where id = ${d.id}`;
    }
  });
  for (const d of drafts.filter((x: any) => x.kind === "restock")) {
    const run: any = await approveRun(base, d.run_id);
    if (!run || run.error) {
      await finish(drafts.filter((x: any) => x.kind !== "restock"));
      return { ok: false, error: run?.error ?? "restock run not found" };
    }
    await sql`update owner_changes set status = 'applied' where id = ${d.id}`;
  }
  await finish(drafts);
  return { ok: true };
}

async function finish(applied: any[]) {
  await putSetting("owner_saved", applied.map((d) => d.id));
  await putSetting("owner_phase", applied.length ? "saved" : "edit");
}

export async function resetOwner() {
  await sql`truncate owner_changes restart identity`;
  await sql`delete from settings where key in ('owner_card', 'owner_phase', 'owner_saved', 'owner_pending')`;
  await sql`delete from messages where channel = 'owner'`;
}

// ---------- typed path ----------

const set = (a: string[]) => new Set(a.map((w) => w.toLowerCase()));
const ASK = set(W.ask), STOCK_IN = set(W.stockIn), PRICE = set(W.price), RUPEES = set(W.rupees), FIX = set(W.fix);
const LOW = set(W.low), MISSED = set(W.missed), SALES = set(W.sales), RESTOCK = set(W.restock), APPROVE = set(W.approve), NO = set(W.noWords);
const YES = set(shop.voice.yesWords);
const any = (tokens: string[], s: Set<string>) => tokens.some((t) => s.has(t));
const MARKERS = [ASK, STOCK_IN, PRICE, RUPEES, FIX, APPROVE];

/** First number in the tokens: digits (72, 20.5) or a Tamil number word. */
function numberIn(tokens: string[]): number | null {
  for (const t of tokens) {
    const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NUMBER_WORDS[t];
    if (n !== undefined) return n;
  }
  return null;
}

type Opt = { sku: string; title: string; price: number };
type Pending =
  | { kind: "stock"; qty: number; options: Opt[] }
  | { kind: "price"; price: number; perKg: boolean; options: Opt[] };
const ORDINALS: Record<string, number> = { first: 0, onnu: 0, rendu: 1, second: 1, moonu: 2, third: 2 };

/** Price change for a resolved item; "kilo 72" on a "5 kg" pack means 5 x 72. */
async function applyPrice(m: Opt, n: number, perKg: boolean): Promise<string> {
  const size = Number(/(\d+(?:\.\d+)?)\s*kg\b/i.exec(m.title)?.[1] ?? 0);
  const kilo = perKg && size > 0;
  const price = kilo ? n * size : n;
  if (price < m.price * 0.5 || price > m.price * 2)
    return fill(R.priceCheck, { item: m.title, current: inr(m.price), asked: inr(n) });
  const { change } = await setPrice(m.sku, price, kilo ? `${inr(n)} a kilo` : undefined);
  return fill(R.priceSet, { item: change.title, label: change.label });
}

async function applyPending(p: Pending, o: Opt): Promise<string> {
  if (p.kind === "stock") {
    const c = await addStock(o.sku, p.qty);
    return fill(R.stockAdded, { item: c.title, label: c.label });
  }
  return applyPrice(o, p.price, p.perKg);
}

export async function handleText(said: string, base: string): Promise<string> {
  const tokens = tokenize(said);
  const phase = await getPhase();

  // an earlier "which one?": a line naming one option (or first/second) applies it, anything else drops it
  const pending = await getSetting<Pending>("owner_pending");
  if (pending) {
    await sql`delete from settings where key = 'owner_pending'`;
    let pick: Opt | undefined;
    const ord = tokens.length <= 2 ? tokens.map((t) => ORDINALS[t]).find((x) => x !== undefined) : undefined;
    if (ord !== undefined) pick = pending.options[ord];
    else if (!any(tokens, STOCK_IN) && !any(tokens, PRICE) && !any(tokens, FIX)) {
      const r = await resolveItem(said, { anyStock: true });
      if (r.resolution === "one") pick = pending.options.find((o) => o.sku === r.matches[0].sku);
    }
    if (pick) return applyPending(pending, pick);
  }

  if (phase === "confirm") {
    if (any(tokens, NO)) {
      await cancelReview();
      return R.cancelled;
    }
    if (any(tokens, YES)) {
      const r = await approveAll(base);
      return r.ok ? R.saved : fill(R.saveFailed, { error: r.error ?? "" });
    }
  }

  if (any(tokens, FIX)) {
    const n = numberIn(tokens);
    const last = (await rawChanges()).pop();
    if (n === null || !last) {
      const gone = await undo();
      return gone ? fill(R.undone, { item: gone.title }) : R.nothingToUndo;
    }
    if (last.kind === "price") {
      const { change } = await setPrice(last.sku, n);
      return fill(R.corrected, { item: change.title, label: change.label });
    }
    if (last.kind === "stock") {
      const c = await addStock(last.sku, Math.round(n), true);
      return fill(R.corrected, { item: c.title, label: c.label });
    }
  }

  if (any(tokens, APPROVE) || (tokens.includes("save") && tokens.includes("all"))) {
    const r = await review();
    if (!r) return R.reviewEmpty;
    // "approve all" / "save all" is the yes: review and save in one step
    if (tokens.includes("all")) {
      const done = await approveAll(base);
      return done.ok ? R.saved : fill(R.saveFailed, { error: done.error ?? "" });
    }
    return r.readBack;
  }
  if (any(tokens, RESTOCK)) {
    const c = await addRestock(base);
    return c ? fill(R.restock, { title: c.title, total: c.label }) : R.restockNone;
  }
  if (any(tokens, LOW) || said.toLowerCase().includes(W.lowPhrases[0])) {
    const card = await saveCard(await lowCard());
    return card.rows.length ? fill(R.low, { n: card.big.split(" ")[0] }) : R.lowNone;
  }
  if (any(tokens, MISSED)) {
    const card = await saveCard(await missedCard());
    return fill(R.missed, { big: card.big, list: card.rows.map((r) => `${r.label} ${r.value}`).join(", ") });
  }
  if (any(tokens, SALES)) {
    const card = await saveCard(await salesCard());
    return fill(R.sales, { total: card.big, n: card.sub.split(" ")[0] });
  }

  // the rest talk about one item: drop the owner words, resolve what is left
  const isStockIn = any(tokens, STOCK_IN);
  // "ponni rice kilo 72": a per-kilo price even without "vilai" or "rupees"
  const kiloPrice = !isStockIn && tokens.includes("kilo") && tokens.some((t) => /^\d/.test(t));
  const wantsPrice = any(tokens, PRICE) || any(tokens, RUPEES) || kiloPrice;
  const isAsk = any(tokens, ASK);
  if (!(wantsPrice || isStockIn || isAsk)) return R.unknown;
  const itemText = tokens.filter((t) => !MARKERS.some((s) => s.has(t))).join(" ");
  const r = await resolveItem(itemText, isAsk && !isStockIn && !wantsPrice ? {} : { anyStock: true });
  const m = r.matches[0];
  if (!m) return R.noItem;

  const options: Opt[] = r.matches.map((x) => ({ sku: x.sku, title: x.title, price: x.price }));
  const askWhich = async (p: Pending) => {
    await putSetting("owner_pending", p);
    return fill(R.ask, { list: options.map((o) => o.title).join(", ") });
  };

  if (isStockIn) {
    const n = numberIn(tokens);
    if (n === null) return R.unknown;
    if (options.length > 1) return askWhich({ kind: "stock", qty: Math.max(1, Math.round(n)), options });
    const c = await addStock(m.sku, Math.max(1, Math.round(n)));
    return fill(R.stockAdded, { item: c.title, label: c.label });
  }
  if (wantsPrice && !isAsk) {
    const n = numberIn(tokens.filter((t) => /^\d/.test(t)).reverse());
    if (n === null) return R.unknown;
    const perKg = tokens.includes("kilo");
    if (options.length > 1) return askWhich({ kind: "price", price: n, perKg, options });
    return applyPrice(options[0], n, perKg);
  }
  const [p] = await sql`select * from products where sku = ${m.sku}`;
  const card = await saveCard(itemCard(p, (await missedCounts()).get(p.sku) ?? 0));
  return fill(R.item, { item: card.title, big: card.big, price: inr(Number(p.price)) });
}

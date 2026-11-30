import { getBill, startCheckout, payBill, addLine, setLine } from "@/lib/bill";
import { logMissed } from "@/lib/missed";
import { nearMatches, resolveItem, type Match } from "@/lib/resolve";
import { upiFor } from "@/lib/upi";
import { shop } from "@/lib/shop";
import { fill, hasBillWord, hasItemWord, isFiller, isPayWord, isRemove, isYes, itemTokens, tokenize } from "@/lib/words";
import { denied, say, getSetting, putSetting, clearSetting } from "../_util";

type Pending =
  | { type: "add"; options: { sku: string; title: string; qty: number }[] }
  | { type: "restock" };

const R = shop.voice.replies;
const rs = (n: number) => `${Math.round(n)} ரூபா`;

export async function POST(req: Request) {
  const d = denied(req);
  if (d) return d;
  const { text } = await req.json();
  const said = String(text ?? "").trim();
  if (!said) return Response.json({ reply: "", bill: await getBill() });
  await say("user", said);

  const out = await handle(said, new URL(req.url).origin);
  await say("agent", out.reply);
  const bill = await getBill();
  const upi = bill.status === "checkout" ? await upiFor(bill.id, bill.total) : undefined;
  return Response.json({ ...out, bill, upi });
}

async function handle(said: string, origin: string): Promise<{ reply: string; lowStock?: unknown[] }> {
  const tokens = tokenize(said);
  const pending = await getSetting<Pending>("counter_pending");
  const setPending = (p: Pending) => putSetting("counter_pending", p);

  // bill pannu -> checkout
  if (hasBillWord(said)) {
    await clearSetting("counter_pending");
    const b = await getBill();
    if (!b.lines.length) return { reply: R.billEmpty };
    await startCheckout();
    const n = b.lines.reduce((s, l) => s + l.qty, 0);
    return { reply: fill(R.bill, { n, total: rs(b.total) }) };
  }

  // paid
  if (tokens.some(isPayWord)) {
    const { bill, lowStock } = await payBill();
    if (!bill.lines.length) return { reply: R.billEmpty };
    await clearSetting("counter_pending");
    await putSetting("counter_lowstock", lowStock);
    if (!lowStock.length) return { reply: `Payment vandhuduchu, ${rs(bill.total)}. Nandri!`, lowStock };
    const l = lowStock[0];
    await setPending({ type: "restock" });
    return { reply: `Payment vandhuduchu. ${l.title} ${l.stock} dhaan irukku, order podava?`, lowStock };
  }

  const rest = tokens.filter((t) => !isFiller(t));

  // remove an item
  if (tokens.some(isRemove)) {
    const r = await resolveItem(said);
    const bill = await getBill();
    const m = [...r.matches, ...(r.outOfStock ? [r.outOfStock] : [])].find((x) => bill.lines.some((l) => l.sku === x.sku));
    if (m) {
      const b = await setLine(m.sku, 0);
      await clearSetting("counter_pending");
      return { reply: fill(R.removed, { item: m.title, total: rs(b.total) }) };
    }
    await clearSetting("counter_pending");
    return { reply: R.declined };
  }

  // yes / seri -> accept pending
  if (rest.length && rest.every(isYes) && pending) {
    await clearSetting("counter_pending");
    if (pending.type === "restock") {
      const res = await fetch(`${origin}/api/merchant/restock`, {
        method: "POST",
        headers: process.env.AGENT_KEY ? { "x-agent-key": process.env.AGENT_KEY } : {},
      }).catch(() => null);
      if (!res || !res.ok) return { reply: "Restock not available yet" };
      return { reply: "Sari, restock check start panniten. Merchant screen-la paarunga." };
    }
    const o = pending.options[0];
    const b = await addLine(o.sku, o.qty);
    return { reply: fill(R.added, { item: o.title, total: rs(b.total) }) };
  }

  // an item phrase
  if (itemTokens(tokens).length) {
    const r = await resolveItem(said);
    if (r.resolution === "one") {
      const m = r.matches[0];
      const b = await addLine(m.sku, r.qty);
      await clearSetting("counter_pending");
      return { reply: fill(R.added, { item: m.title, total: rs(b.total) }) };
    }
    if (r.resolution === "many") {
      await setPending({ type: "add", options: r.matches.map((m) => ({ sku: m.sku, title: m.title, qty: r.qty })) });
      const list = r.matches.map((m: Match) => `${m.title} ${Math.round(m.price)}`).join(", ");
      return { reply: `${list}. எது வேணும்?` };
    }
    if (r.outOfStock) {
      await logMissed(said, r.outOfStock.sku, r.qty);
      if (r.substitute) {
        const s = r.substitute;
        await setPending({ type: "add", options: [{ sku: s.sku, title: s.title, qty: r.qty }] });
        return { reply: `${r.outOfStock.title} இப்போ stock இல்லங்க. ${s.title} இருக்கு, ${rs(s.price)}. போடட்டுமா?` };
      }
      return { reply: `${r.outOfStock.title} இப்போ stock இல்லங்க.` };
    }
    if (r.resolution === "none" && hasItemWord(said)) {
      const near = await nearMatches(said);
      if (near.length) {
        await setPending({ type: "add", options: near.map((m) => ({ sku: m.sku, title: m.title, qty: r.qty })) });
        return { reply: `${near.map((m) => `${m.title} ${Math.round(m.price)}`).join(", ")}. எது வேணும்?` };
      }
      await logMissed(said, null, r.qty);
      return { reply: fill(R.notStocked, { item: itemTokens(tokens).join(" ") }) };
    }
  }

  return { reply: "Puriyala, thirumbi sollunga" };
}

import { sql } from "../db";
import { freeQty, getDistributor } from "./distributors";
import { llm } from "./llm";

const money = (n: number) => `Rs ${Math.round(n)}`;

export function agentCard(id: string, origin: string) {
  const d = getDistributor(id);
  if (!d) return null;
  return {
    name: d.name,
    description: `${d.name}: quotes, bargains within its floor price and takes purchase orders. Terms: ${d.terms}.`,
    url: `${origin}/api/a2a/distributor/${id}`,
    version: "1.0.0",
    protocolVersion: "0.3.0",
    capabilities: { streaming: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    skills: [
      { id: "quote", name: "Quote", description: "Price, delivery days and stock for items", tags: ["quote"] },
      { id: "counter", name: "Counter-offer", description: "Bargain down to the floor price, never below", tags: ["negotiation"] },
      { id: "order", name: "Purchase order", description: d.poNeedsApproval ? "Needs the distributor's approval" : "Placed immediately", tags: ["order"] },
    ],
  };
}

const titleOf = async (sku: string) => {
  const [r] = await sql`select title from products where sku = ${sku}`;
  return (r?.title as string) ?? sku;
};

/** Handle one A2A data part. Returns the reply data and a one-line text for the thread. */
export async function handle(id: string, data: any): Promise<{ data: any; text: string; inText: string }> {
  const d = getDistributor(id)!;
  const type = data?.type;

  if (type === "quote_request") {
    const items: any[] = [];
    const lines: string[] = [];
    const asked: string[] = [];
    for (const it of data.items ?? []) {
      const p = d.items[it.sku];
      const t = await titleOf(it.sku);
      asked.push(`${it.qty} x ${t}`);
      if (!p || p.stock < it.qty) {
        items.push({ sku: it.sku, available: false });
        lines.push(`${t}: not available`);
        continue;
      }
      items.push({
        sku: it.sku,
        available: true,
        listPrice: p.listPrice,
        deliveryDays: p.deliveryDays,
        stock: p.stock,
        scheme: p.scheme ?? null,
        freeQty: freeQty(p.scheme, it.qty),
        truckPrice: p.truckPrice ?? null,
        truckDays: p.truckDays ?? null,
      });
      lines.push(
        `${t}: ${money(p.listPrice)}, ${p.deliveryDays}d` +
          (p.scheme ? `, ${p.scheme}` : "") +
          (p.truckPrice ? `, truck ${money(p.truckPrice)} in ${p.truckDays}d` : ""),
      );
    }
    let text = `Quote: ${lines.join("; ")}. Terms: ${d.terms}.`;
    const extra: any = {};
    if (d.upsell) {
      const t = await titleOf(d.upsell.sku);
      extra.upsell = { ...d.upsell, title: t, price: Math.round(d.upsell.listPrice * (1 - d.upsell.discountPct / 100)) };
      text += ` Bulk offer: ${d.upsell.qty} x ${t} at ${extra.upsell.price} (${d.upsell.discountPct}% off).`;
    }
    return { data: { type: "quote", distributor: id, terms: d.terms, items, ...extra }, text, inText: `Quote request: ${asked.join(", ")}` };
  }

  if (type === "counter_offer") {
    const p = d.items[data.sku];
    const t = await titleOf(data.sku);
    const ask = Number(data.askPrice);
    const current = Number(data.currentPrice ?? p?.listPrice);
    if (!p) return { data: { type: "counter_response", sku: data.sku, accepted: false, price: null }, text: `${t}: not available.`, inText: `Counter on ${t}` };
    // Code guardrail: never below the floor, whatever any language model says.
    const accepted = ask >= p.floorPrice;
    const price = accepted ? ask : Math.max(p.floorPrice, Math.round((ask + current) / 2));
    let note = accepted ? `${t}: ${money(price)} accepted.` : `${t}: ${money(price)} is the best I can do.`;
    const n = await llm(d.persona, `The buyer asks ${ask} for ${t}. You ${accepted ? "accept" : "counter at"} ${price}. Write one short sentence to the buyer. Do not mention any other price.`);
    if (n && !/\d/.test(n.replace(String(price), ""))) note = `${note} ${n}`;
    return {
      data: { type: "counter_response", sku: data.sku, accepted, price, floor: undefined, note },
      text: note,
      inText: `Counter on ${t}: ${money(ask)} for ${data.qty}`,
    };
  }

  if (type === "purchase_order") {
    const lines: any[] = data.lines ?? [];
    const bad = lines.find((l) => d.items[l.sku] && Number(l.price) < d.items[l.sku].floorPrice);
    const status = bad ? "rejected" : d.poNeedsApproval ? "pending" : "placed";
    const total = lines.reduce((s, l) => s + Number(l.price) * Number(l.qty), 0);
    const reason = bad ? "Price below my floor" : null;
    const [po] = await sql`insert into purchase_orders (run_id, distributor_id, status, lines, total, reason)
      values (${data.runId ?? null}, ${id}, ${status}, ${sql.json(lines)}, ${total}, ${reason}) returning id`;
    const text =
      status === "placed"
        ? `Order #${po.id} placed (${money(total)}). Delivery as quoted.`
        : status === "pending"
          ? `Order #${po.id} received (${money(total)}). I will confirm after checking stock.`
          : `Order #${po.id} rejected: ${reason}.`;
    return { data: { type: "po_reply", poId: po.id, status, total }, text, inText: `Purchase order ${money(total)}: ${lines.length} line(s)` };
  }

  return { data: { type: "error", error: "unknown type" }, text: "I did not understand that request.", inText: "?" };
}

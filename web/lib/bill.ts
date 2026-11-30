import { sql } from "./db";

export type BillLine = { sku: string; title: string; qty: number; unitPrice: number; lineTotal: number };
export type Bill = { id: number; status: string; lines: BillLine[]; total: number };
export type LowStock = { sku: string; title: string; stock: number; minStock: number };

async function openRow() {
  const [r] = await sql`select id from bills where status in ('open','checkout') order by id desc limit 1`;
  if (r) return r.id as number;
  const [n] = await sql`insert into bills default values returning id`;
  return n.id as number;
}

export async function getBill(id?: number): Promise<Bill> {
  const billId = id ?? (await openRow());
  const [b] = await sql`select id, status, total::float as total from bills where id = ${billId}`;
  const lines = await sql`select sku, title, qty, unit_price::float as "unitPrice", (qty * unit_price)::float as "lineTotal"
    from bill_lines where bill_id = ${billId} order by sku`;
  return { id: b.id, status: b.status, total: b.total, lines: lines as unknown as BillLine[] };
}

/** Set a line's qty (0 removes). Any change reopens a bill that was at checkout. */
export async function setLine(sku: string, qty: number): Promise<Bill> {
  const id = await openRow();
  if (qty <= 0) await sql`delete from bill_lines where bill_id = ${id} and sku = ${sku}`;
  else {
    const [p] = await sql`select title, price from products where sku = ${sku}`;
    if (!p) throw new Error("unknown sku");
    await sql`insert into bill_lines (bill_id, sku, title, qty, unit_price) values (${id}, ${sku}, ${p.title}, ${qty}, ${p.price})
      on conflict (bill_id, sku) do update set qty = excluded.qty`;
  }
  await sql`update bills set status = 'open', total = (select coalesce(sum(qty * unit_price), 0) from bill_lines where bill_id = ${id}) where id = ${id}`;
  return getBill(id);
}

export async function addLine(sku: string, qty: number): Promise<Bill> {
  const b = await getBill();
  return setLine(sku, (b.lines.find((l) => l.sku === sku)?.qty ?? 0) + qty);
}

export async function cancelBill(): Promise<Bill> {
  const id = await openRow();
  await sql`update bills set status = 'cancelled' where id = ${id}`;
  return getBill();
}

export async function startCheckout(): Promise<Bill> {
  const b = await getBill();
  await sql`update bills set status = 'checkout' where id = ${b.id}`;
  return getBill(b.id);
}

export async function payBill(): Promise<{ bill: Bill; lowStock: LowStock[] }> {
  const b = await getBill();
  if (!b.lines.length) return { bill: b, lowStock: [] };
  await sql.begin(async (tx) => {
    await tx`update bills set status = 'paid', paid_at = now() where id = ${b.id}`;
    for (const l of b.lines) await tx`update products set stock = greatest(stock - ${l.qty}, 0) where sku = ${l.sku}`;
  });
  const skus = b.lines.map((l) => l.sku);
  const low = await sql`select sku, title, stock, min_stock as "minStock" from products
    where sku in ${sql(skus)} and stock < min_stock order by sku`;
  const bill = await getBill(b.id);
  return { bill, lowStock: low as unknown as LowStock[] };
}

export async function lostSale(text: string, sku: string | null, qty: number) {
  await sql`insert into lost_sales (sku, text, qty) values (${sku}, ${text}, ${qty})`;
  if (sku) await sql`update products set lost_sales_week = lost_sales_week + 1 where sku = ${sku}`;
}

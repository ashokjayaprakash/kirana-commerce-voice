// Single source of truth for the schema (a TS string so it ships in the Vercel bundle without fs).
export const schemaSql = `
create table if not exists products (
  sku text primary key,
  title text not null,
  group_name text,
  category text,
  price numeric not null,
  unit text,
  stock integer not null default 0,
  min_stock integer not null default 5,
  avg_daily_sales numeric not null default 0,
  reorder_qty integer not null default 10,
  purchase_prices jsonb not null default '[]',
  aliases jsonb not null default '[]',
  lost_sales_week integer not null default 0
);
create table if not exists bills (
  id serial primary key,
  status text not null default 'open',
  total numeric not null default 0,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists bill_lines (
  bill_id integer not null references bills(id) on delete cascade,
  sku text not null,
  title text not null,
  qty integer not null,
  unit_price numeric not null,
  primary key (bill_id, sku)
);
create table if not exists lost_sales (
  id serial primary key,
  sku text,
  text text not null,
  qty integer not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists settings (
  key text primary key,
  value jsonb not null
);
create table if not exists restock_runs (
  id serial primary key,
  status text not null default 'running',
  created_at timestamptz not null default now(),
  view jsonb not null default '{}'
);
create table if not exists purchase_orders (
  id serial primary key,
  run_id integer,
  distributor_id text not null,
  status text not null default 'pending',
  lines jsonb not null default '[]',
  total numeric not null default 0,
  reason text
);
create table if not exists messages (
  id serial primary key,
  run_id integer,
  channel text not null,
  role text not null,
  text text not null,
  created_at timestamptz not null default now()
);
create table if not exists tool_log (
  id serial primary key,
  source text not null,
  tool text not null,
  args jsonb,
  result jsonb,
  created_at timestamptz not null default now()
);
alter table purchase_orders add column if not exists created_at timestamptz not null default now();
create table if not exists owner_changes (
  id serial primary key,
  kind text not null,
  sku text,
  title text not null,
  qty integer,
  price_before numeric,
  price_after numeric,
  stock_before integer,
  amount numeric not null default 0,
  run_id integer,
  status text not null default 'draft',
  note text,
  created_at timestamptz not null default now()
);
`;

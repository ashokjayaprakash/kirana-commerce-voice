"use client";
import { useEffect, useMemo, useState } from "react";
import { inr } from "../ui/prefs";
import "./browse.css";

type Product = { sku: string; title: string; unit: string | null; price: number; stock: number; minStock: number; avgDaily: number };
type Bill = { id: number; paidAt: string; total: number; items: string };
type Filter = "all" | "low" | "out";

const days = (p: Product) => (p.avgDaily > 0 ? p.stock / p.avgDaily : Infinity);
const status = (p: Product) => (p.stock <= 0 ? "out" : p.stock < p.minStock ? "low" : "ok");
const TAG = { out: ["bad", "Out"], low: ["warn", "Running low"], ok: ["ok", "OK"] } as const;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export default function BrowseClient() {
  const [data, setData] = useState<{ products: Product[]; bills: Bill[] } | null>(null);
  const [tab, setTab] = useState<"stock" | "sales">("stock");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/browse", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => live && setData(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  const rows = useMemo(() => {
    const all = [...(data?.products ?? [])].sort((a, b) => days(a) - days(b) || a.title.localeCompare(b.title));
    return all.filter((p) => (filter === "all" ? true : filter === "out" ? p.stock <= 0 : status(p) !== "ok"));
  }, [data, filter]);

  const bills = data?.bills ?? [];
  const sum = bills.reduce((s, b) => s + b.total, 0);

  return (
    <div className="browse">
      <h1>Browse</h1>
      <div className="b-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "stock"} className={tab === "stock" ? "on" : ""} onClick={() => setTab("stock")}>Stock</button>
        <button role="tab" aria-selected={tab === "sales"} className={tab === "sales" ? "on" : ""} onClick={() => setTab("sales")}>Sales today</button>
      </div>

      {!data && <p className="b-muted">Loading...</p>}

      {data && tab === "stock" && (
        <>
          <div className="b-filters">
            {(["all", "low", "out"] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "low" ? "Running low" : "Out"}
              </button>
            ))}
          </div>
          <div className="b-scroll">
            <table>
              <thead>
                <tr><th>Item</th><th className="n">In stock</th><th className="n">Price</th><th className="n">Sold/day</th><th>Days left</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const d = days(p);
                  const [tone, label] = TAG[status(p)];
                  return (
                    <tr key={p.sku}>
                      <td>{p.title}</td>
                      <td className="n">{p.stock}{p.unit ? ` ${p.unit}` : ""}</td>
                      <td className="n">{inr(p.price)}</td>
                      <td className="n">{p.avgDaily > 0 ? p.avgDaily : "-"}</td>
                      <td>
                        <span className="b-days">
                          <span className="b-bar" aria-hidden="true"><i className={tone} style={{ width: `${Number.isFinite(d) ? Math.min(100, (d / 14) * 100) : 100}%` }} /></span>
                          {Number.isFinite(d) ? `${Math.round(d * 10) / 10} d` : "-"}
                        </span>
                      </td>
                      <td><span className={`tag ${tone}`}>{label}</span></td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={6} className="b-muted">Nothing here.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {data && tab === "sales" && (
        <>
          <h2 className="b-sum">{inr(sum)} from {bills.length} bill{bills.length === 1 ? "" : "s"}</h2>
          <div className="b-scroll">
            <table>
              <thead><tr><th>Time</th><th>Bill</th><th>Items</th><th className="n">Amount</th></tr></thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td>{time(b.paidAt)}</td>
                    <td>#{b.id}</td>
                    <td>{b.items}</td>
                    <td className="n">{inr(b.total)}</td>
                  </tr>
                ))}
                {bills.length === 0 && <tr><td colSpan={4} className="b-muted">No paid bills yet today.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

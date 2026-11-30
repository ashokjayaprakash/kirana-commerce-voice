"use client";
import { useCallback, useEffect, useState } from "react";
import "./merchant.css";

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
const J = { "content-type": "application/json" };

export default function Merchant() {
  const [sum, setSum] = useState<any>(null);
  const [run, setRun] = useState<any>(null);
  const [runId, setRunId] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [set, setSet] = useState<any>(null);
  const [saved, setSaved] = useState("");

  const load = useCallback(async () => {
    try {
      setSum(await (await fetch("/api/merchant/summary")).json());
      if (runId) setRun(await (await fetch(`/api/merchant/restock/${runId}`)).json());
    } catch {}
  }, [runId]);
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    fetch("/api/merchant/settings").then((r) => r.json()).then(setSet);
  }, []);

  const start = async () => {
    setBusy("Checking stock and talking to distributors...");
    setRun(null);
    const r = await (await fetch("/api/merchant/restock", { method: "POST" })).json();
    setRunId(r.runId);
    setBusy("");
  };
  const approve = async (alternatives: boolean) => {
    setBusy("Sending orders...");
    setRun(await (await fetch(`/api/merchant/restock/${runId}/approve`, { method: "POST", headers: J, body: JSON.stringify({ alternatives }) })).json());
    setBusy("");
  };
  const save = async () => {
    setSet(await (await fetch("/api/merchant/settings", { method: "POST", headers: J, body: JSON.stringify(set) })).json());
    setSaved("Saved");
    setTimeout(() => setSaved(""), 2000);
  };

  const m = run?.mandate;
  const used = sum?.spending?.used ?? 0;
  const limit = sum?.spending?.limit ?? 1;
  const pct = (n: number) => Math.min(100, (n / limit) * 100);
  const channels: string[] = run ? [...new Set<string>(run.messages.map((x: any) => x.channel))] : [];

  return (
    <div className="mer">
      <h1>Merchant</h1>
      <section className="box">
        <h2>Today</h2>
        {sum ? (
          <div className="stats">
            <div><b>{rs(sum.salesToday)}</b><span>sales today</span></div>
            <div><b>{sum.bills}</b><span>bills</span></div>
            <div><b>{sum.missedAsks}</b><span>missed asks (7d)</span></div>
          </div>
        ) : <p>Loading...</p>}
        {sum?.low?.length > 0 && (
          <p className="low">Low: {sum.low.map((l: any) => `${l.title} (${l.daysLeft}d)`).join(" · ")}</p>
        )}
        <div className="bar" title="spending limit">
          <i className="used" style={{ width: `${pct(used)}%` }} />
          {m && <i className="new" style={{ left: `${pct(used)}%`, width: `${Math.min(pct(m.total) - pct(used), 100 - pct(used))}%` }} />}
        </div>
        <small>Spending {rs(used)} of {rs(limit)} in {sum?.spending?.periodDays} days{m ? ` · this run adds ${rs(m.thisRun)}` : ""}</small>
        <div><button onClick={start} disabled={!!busy}>Run restock check</button> <span className="muted">{busy}</span></div>
      </section>

      {run && (
        <>
          <section className="box">
            <h2>Negotiation</h2>
            <div className="threads">
              {channels.map((c) => (
                <div key={c} className="thread">
                  <h3>{c}</h3>
                  {run.messages.filter((x: any) => x.channel === c).map((x: any) => (
                    <p key={x.id} className={x.role}>{x.text}</p>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section className="box">
            <h2>Best offer per item</h2>
            <table>
              <thead><tr><th>Item</th><th>Qty</th><th>Stock</th><th>From</th><th>Price</th><th>Days</th><th>Why</th></tr></thead>
              <tbody>
                {run.decisions.map((d: any) => (
                  <tr key={d.sku}>
                    <td>{d.title}</td><td>{d.qty}</td><td>{d.stock} ({d.daysLeft ?? "-"}d)</td>
                    <td>{d.chosen?.name}</td><td>{d.chosen && rs(d.chosen.price)}{d.chosen?.free ? ` +${d.chosen.free} free` : ""}</td>
                    <td>{d.chosen?.days}</td><td className="why">{d.reason}</td>
                  </tr>
                ))}
                {run.upsell.map((u: any) => (
                  <tr key={u.sku} className="upsell"><td colSpan={7}>Bulk offer: {u.qty} x {u.title} at {rs(u.price)}. {u.reason}</td></tr>
                ))}
              </tbody>
            </table>
            <p>{run.summary}</p>
            <div className="bar"><i className="used" style={{ width: `${pct(m.used)}%` }} /><i className={m.ok ? "new" : "bad"} style={{ left: `${pct(m.used)}%`, width: `${Math.max(0, pct(m.total) - pct(m.used))}%` }} /></div>
            <small>{rs(m.total)} of {rs(m.limit)} limit</small>
            {run.status === "review" && <div><button onClick={() => approve(false)} disabled={!!busy || !m.ok}>Approve {rs(m.thisRun)}</button></div>}
          </section>

          {run.orders.length > 0 && (
            <section className="box">
              <h2>Orders</h2>
              {run.orders.map((o: any) => (
                <p key={o.id}>#{o.id} {o.distributor_id}: {rs(o.total)} <span className={`tag ${o.status}`}>{o.status === "pending" ? "waiting for distributor" : o.status}</span>{o.reason ? ` (${o.reason})` : ""}</p>
              ))}
            </section>
          )}

          {run.alternative && (
            <section className="box warn">
              <h2>Order rejected</h2>
              <p>{run.alternative.text}</p>
              {!run.alternative.sent && run.alternative.orders.length > 0 && (
                <button onClick={() => approve(true)} disabled={!!busy || !run.alternative.ok}>Approve alternatives {rs(run.alternative.total)}</button>
              )}
              {run.alternative.sent && <b>Alternative orders sent.</b>}
            </section>
          )}
        </>
      )}

      {set && (
        <section className="box">
          <h2>Settings</h2>
          <div className="form">
            {([
              ["limit", "Spending limit (Rs)"], ["periodDays", "Period (days)"], ["approvalAbove", "Approval above (Rs)"],
              ["reorderDays", "Reorder when days left <"], ["maxRounds", "Max bargaining rounds"],
              ["openingDiscountPct", "Opening discount %"], ["trendBandPct", "Price trend band %"],
            ] as const).map(([k, label]) => (
              <label key={k}>{label}<input type="number" value={set[k]} onChange={(e) => setSet({ ...set, [k]: Number(e.target.value) })} /></label>
            ))}
            <label>Distributors<input value={set.distributors.join(",")} onChange={(e) => setSet({ ...set, distributors: e.target.value.split(",").map((x: string) => x.trim()).filter(Boolean) })} /></label>
          </div>
          <button onClick={save}>Save settings</button> <span className="muted">{saved}</span>
        </section>
      )}
    </div>
  );
}

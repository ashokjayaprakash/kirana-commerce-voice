"use client";
import { use, useCallback, useEffect, useState } from "react";
import "./distributor.css";

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;

export default function Distributor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [v, setV] = useState<any>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setV(await (await fetch(`/api/distributor/${id}`)).json());
    } catch {}
  }, [id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  const decide = async (poId: number, decision: "approve" | "reject") => {
    await fetch(`/api/distributor/${id}/orders/${poId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, reason: reasons[poId] }),
    });
    load();
  };

  if (!v) return <p>Loading...</p>;
  if (v.error) return <p>Distributor not found.</p>;
  return (
    <div className="phone">
      <div className="dhead"><b>{v.name}</b><span>{v.terms}</span></div>
      <div className="dthread">
        {v.thread.length === 0 && <p className="muted">No messages yet. Waiting for the merchant agent.</p>}
        {v.thread.map((m: any) => (
          <p key={m.id} className={m.role}>{m.text}</p>
        ))}
      </div>
      {v.orders.map((o: any) => (
        <div key={o.id} className="order">
          <b>Order #{o.id} · {rs(o.total)}</b>
          <ul>{o.lines.map((l: any) => <li key={l.sku}>{l.qty} x {l.title} @ {rs(l.price)}{l.free ? ` (+${l.free} free)` : ""}</li>)}</ul>
          {o.status === "pending" ? (
            <>
              <input placeholder="Reason (if rejecting)" value={reasons[o.id] ?? ""} onChange={(e) => setReasons({ ...reasons, [o.id]: e.target.value })} />
              <div className="btns">
                <button className="ok" onClick={() => decide(o.id, "approve")}>Approve</button>
                <button className="no" onClick={() => decide(o.id, "reject")}>Reject</button>
              </div>
            </>
          ) : (
            <span className={`tag ${o.status}`}>{o.status}{o.reason ? `: ${o.reason}` : ""}</span>
          )}
        </div>
      ))}
    </div>
  );
}

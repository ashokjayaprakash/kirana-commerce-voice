"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import VoicePanel from "./voice-panel";

type Line = { sku: string; title: string; qty: number; unitPrice: number; lineTotal: number };
type Msg = { id: number; role: string; text: string };
type State = {
  bill: { id: number; status: string; lines: Line[]; total: number };
  upi?: { url: string; qrDataUrl: string };
  lowStock: { sku: string; title: string; stock: number; minStock: number }[];
};

const post = (url: string, body?: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

export default function CounterClient() {
  const [st, setSt] = useState<State | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sarvamKey, setSarvamKey] = useState(true);
  const since = useRef(0);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/counter/state?since=${since.current}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setSt(d);
      if (d.messages.length) {
        since.current = d.messages[d.messages.length - 1].id;
        setMsgs((m) => [...m, ...d.messages]);
      }
    } catch {}
  }, []);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 1000);
    fetch("/api/health").then((r) => r.json()).then((h) => setSarvamKey(!!h.keys?.sarvam)).catch(() => {});
    return () => clearInterval(t);
  }, [poll]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    await post("/api/counter/text", { text: t });
    poll();
  }
  async function act(url: string) {
    await post(url);
    if (url.endsWith("reset")) {
      since.current = 0;
      setMsgs([]);
    }
    poll();
  }

  const bill = st?.bill;
  return (
    <div className="counter">
      <header className="ctop">
        <a href="/">Murugan Stores</a>
        <button className="ghost" onClick={() => act("/api/counter/reset")}>Reset data</button>
      </header>
      {!sarvamKey && <div className="banner">Voice key not set. Typing below works without any key.</div>}
      <div className="cols">
        <section className="panel bill">
          <h2>Bill {bill ? `#${bill.id}` : ""}</h2>
          {bill && bill.lines.length === 0 && <p className="muted">No items yet. Say or type an item.</p>}
          {bill?.lines.map((l) => (
            <div className="line" key={l.sku}>
              <span className="t">{l.title}</span>
              <span className="q">{l.qty} × {l.unitPrice}</span>
              <b>₹{l.lineTotal}</b>
            </div>
          ))}
          <div className="total"><span>Total</span><b>₹{bill?.total ?? 0}</b></div>
          {bill?.status === "checkout" && st?.upi && (
            <div className="qr">
              <img src={st.upi.qrDataUrl} alt="UPI QR" width={220} height={220} />
              <div className="muted">Scan to pay ₹{bill.total}</div>
              <button onClick={() => act("/api/counter/pay")}>Customer paid</button>
            </div>
          )}
          {bill?.status === "open" && bill.lines.length > 0 && (
            <button onClick={() => act("/api/counter/checkout")}>Bill pannu</button>
          )}
        </section>
        <div className="side">
          {st && st.lowStock.length > 0 && (
            <section className="panel alert">
              <h3>Low stock</h3>
              {st.lowStock.map((l) => (
                <div key={l.sku}>{l.title}: {l.stock} left (min {l.minStock})</div>
              ))}
              <p className="muted">Say or type "seri" to order.</p>
            </section>
          )}
          <VoicePanel />
          <section className="panel chat">
            <h3>Conversation</h3>
            <div className="msgs">
              {msgs.map((m) => (
                <div key={m.id} className={`msg ${m.role}`}>{m.text}</div>
              ))}
            </div>
            <form onSubmit={send} className="row">
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder='e.g. rendu kilo ponni rice' />
              <button type="submit">Send</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

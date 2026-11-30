"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Console, { type Bubble } from "../ui/Console";
import { AlertBar, DoneOverlay, Empty, Lines, type LineItem } from "../ui/parts";
import { shop } from "../../lib/shop";
import { inr } from "../ui/prefs";
import { useStrip } from "../ui/VoiceStrip";
import { useVoice } from "../ui/useVoice";

type Line = { sku: string; title: string; qty: number; unitPrice: number; lineTotal: number };
type Low = { sku: string; title: string; stock: number; minStock: number };
type State = {
  bill: { id: number; status: string; lines: Line[]; total: number };
  upi?: { url: string; qrDataUrl: string };
  lowStock: Low[];
  lastPaid: { id: number; total: number; paidAt: string } | null;
};

const post = (url: string, body?: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

export default function CounterClient({ storeName, upiVpa }: { storeName: string; upiVpa: string }) {
  const [st, setSt] = useState<State | null>(null);
  const [msgs, setMsgs] = useState<Bubble[]>([]);
  const [paid, setPaid] = useState<number | null>(null); // total of the bill that was just paid
  const [low, setLow] = useState<Low[]>([]);
  const since = useRef(0);
  const seenPaid = useRef<number | null>(null); // latest paid bill id at page load, then the last one shown
  const paidTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const voice = useVoice("counter");
  const strip = useStrip(voice.state);

  const stopVoice = useRef(voice.stop);
  stopVoice.current = voice.stop;

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/counter/state?since=${since.current}`, { cache: "no-store" });
      if (!r.ok) return;
      const d: State & { messages: Bubble[] } = await r.json();
      setSt(d);
      if (d.messages.length) {
        since.current = d.messages[d.messages.length - 1].id;
        setMsgs((m) => [...m, ...d.messages]);
      }
      // The paid overlay shows only when a new paid bill appears after the page loaded (cancel never triggers it).
      const lp = d.lastPaid?.id ?? 0;
      if (seenPaid.current === null) seenPaid.current = lp;
      else if (d.lastPaid && lp > seenPaid.current) {
        seenPaid.current = lp;
        void stopVoice.current(); // paid: the call ends, the mic goes back to "Tap the mic"
        setMsgs([]);
        setPaid(d.lastPaid.total);
        setLow(d.lowStock);
        if (paidTimer.current) clearTimeout(paidTimer.current);
        paidTimer.current = setTimeout(() => setPaid(null), 7000);
      } else if (d.bill.status === "open" && d.bill.lines.length) setLow([]);
    } catch {}
  }, []);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 1000);
    return () => {
      clearInterval(t);
      if (paidTimer.current) clearTimeout(paidTimer.current);
    };
  }, [poll]);

  const act = async (url: string) => {
    await post(url);
    poll();
  };

  const bill = st?.bill;
  const items: LineItem[] = (bill?.lines ?? []).map((l) => ({
    key: l.sku,
    name: l.title,
    meta: `${l.qty} × ${inr(l.unitPrice)}`,
    amount: inr(l.lineTotal),
  }));
  const n = items.length;
  const total = bill?.total ?? 0;

  const lowText = (l: Low) => `${l.title}: ${l.stock} left.`;
  const lowBar = low.length > 0 && (
    <AlertBar>
      <b>Low stock</b> · {low.map(lowText).join(" ")} Say &quot;seri&quot; to order.
    </AlertBar>
  );

  let overlay: React.ReactNode = null;
  if (bill?.status === "checkout" && st?.upi) {
    overlay = (
      <div className="ov fresh" role="dialog" aria-label="Scan to pay">
        <span className="ov-kicker">Scan to pay</span>
        <b className="ov-bigtext">{inr(total)}</b>
        <div className="qrbox">
          <img src={st.upi.qrDataUrl} alt={`UPI QR for ${inr(total)}`} width={208} height={208} />
        </div>
        <span className="ov-sub">{upiVpa} · any UPI app</span>
        <div className="actions" style={{ width: "100%", marginTop: "auto" }}>
          <button type="button" className="primary" onClick={() => act("/api/counter/pay")}>Customer paid</button>
        </div>
      </div>
    );
  } else if (paid !== null) {
    overlay = (
      <DoneOverlay big={`${inr(paid)} received`} sub="Sale saved · stock updated" onClose={() => setPaid(null)}>
        {low.length > 0 && (
          <div className="alertbar fresh" style={{ width: "100%", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
            <b>Low stock: {low.map((l) => l.title).join(", ")}</b>
            <span>{low.map((l) => `${l.stock} left (min ${l.minStock})`).join(" · ")}. Say &quot;seri&quot; to order.</span>
          </div>
        )}
      </DoneOverlay>
    );
  }

  return (
    <Console
      title={storeName}
      badge={voice.lang && voice.lang in shop.voice.languages ? `${shop.voice.languages[voice.lang as keyof typeof shop.voice.languages].name} · auto` : "TA · EN"}
      strip={strip}
      voiceOn={voice.on}
      onMic={voice.toggle}
      messages={msgs}
      listTitle="Bill"
      list={<Lines items={items} empty={<Empty title="Ask for anything" text="Items appear here as you say them." />} />}
      actions={
        bill?.status === "open" && n > 0 ? (
          <div className="actions">
            <button type="button" className="primary" onClick={() => act("/api/counter/checkout")}>Bill pannu</button>
          </div>
        ) : null
      }
      totalLabel={`Total · ${n} ${n === 1 ? "item" : "items"}`}
      total={inr(total)}
      alert={lowBar || undefined}
      chips={low.map((l) => (
        <span key={l.sku} className={`chip ${l.stock === 0 ? "bad" : "warn"}`}>{l.title} · {l.stock}</span>
      ))}
      overlay={overlay}
      idleCaption="Vanakkam! Enna venum?"
    />
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Console, { type Bubble } from "../ui/Console";
import { AnswerCard, ConfirmOverlay, DoneOverlay, Empty, Lines, useHold, type Card, type LineItem } from "../ui/parts";
import { inr } from "../ui/prefs";
import { useStrip } from "../ui/VoiceStrip";
import { useVoice } from "../ui/useVoice";

type Change = { id: number; kind: string; sku: string | null; title: string; label: string; detail: string; amount: number };
type State = {
  phase: "edit" | "confirm" | "saved";
  changes: Change[];
  spend: { draft: number; used: number; limit: number };
  card: Card | null;
};
type Prod = { sku: string; title: string; stock: number; minStock: number };

const post = (url: string, body?: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

export default function OwnerClient({ storeName }: { storeName: string }) {
  const [st, setSt] = useState<State | null>(null);
  const [msgs, setMsgs] = useState<Bubble[]>([]);
  const [low, setLow] = useState<Prod[]>([]);
  const saved = useHold<Change[]>(); // the "Saved" overlay, held at least 8 s whatever the server phase does
  const since = useRef(0);
  const lastPhase = useRef<string>("");
  const seenSaved = useRef<string | null>(null); // ids of the last save shown (null until the first poll)

  const voice = useVoice("owner");
  const strip = useStrip(voice.state);

  const loadLow = useCallback(async () => {
    try {
      const d: { products: Prod[] } = await (await fetch("/api/browse", { cache: "no-store" })).json();
      setLow(d.products.filter((p) => p.stock < p.minStock).sort((a, b) => a.stock - b.stock).slice(0, 6));
    } catch {}
  }, []);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/owner/state?since=${since.current}`, { cache: "no-store" });
      if (!r.ok) return;
      const d: State & { messages: Bubble[] } = await r.json();
      setSt(d);
      if (d.messages.length) {
        since.current = d.messages[d.messages.length - 1].id;
        setMsgs((m) => [...m, ...d.messages]);
      }
      const sig = d.phase === "saved" ? d.changes.map((c) => c.id).join(",") : null;
      if (seenSaved.current === null) seenSaved.current = sig ?? "";
      else if (sig && sig !== seenSaved.current) {
        seenSaved.current = sig;
        saved.show(d.changes);
        void loadLow();
      } else if (d.phase === "edit" && d.changes.length > 0) saved.next(); // a new draft line started
      lastPhase.current = d.phase;
    } catch {}
  }, [loadLow, saved.show, saved.next]);

  useEffect(() => {
    poll();
    loadLow();
    const t = setInterval(poll, 1000);
    return () => clearInterval(t);
  }, [poll, loadLow]);

  const act = async (url: string, body?: unknown) => {
    await post(url, body);
    poll();
  };

  const phase = st?.phase ?? "edit";
  const shown = phase === "saved" ? [] : (st?.changes ?? []);
  const items: LineItem[] = shown.map((c) => ({ key: String(c.id), name: c.title, meta: c.detail, amount: c.label }));
  const n = items.length;
  const spend = st?.spend ?? { draft: 0, used: 0, limit: 1 };
  const pct = (x: number) => Math.min(100, Math.max(0, (x / (spend.limit || 1)) * 100));

  let overlay: React.ReactNode = null;
  if (phase === "confirm") {
    overlay = (
      <ConfirmOverlay
        title="Approve these changes?"
        lines={(st?.changes ?? []).map((c) => ({ name: c.title, amount: c.label }))}
        totalLabel="Total spend"
        total={inr(spend.draft)}
        bar={[pct(spend.used), pct(spend.draft)]}
        note={`${inr(spend.used)} + ${inr(spend.draft)} of ${inr(spend.limit)} this month`}
        yes="Approve all"
        no="Vendam"
        onYes={() => act("/api/owner/approve")}
        onNo={() => act("/api/owner/cancel")}
      />
    );
  } else if (saved.held) {
    const cs = saved.held;
    overlay = (
      <DoneOverlay big="Saved" sub={`${cs.length} change${cs.length === 1 ? "" : "s"} applied`} onClose={saved.close}>
        <div className="ov-list" style={{ width: "100%" }}>
          {cs.map((c) => (
            <div className="ov-row" key={c.id}><span>{c.title}</span><b>{c.label}</b></div>
          ))}
        </div>
      </DoneOverlay>
    );
  }

  const card = (phase === "edit" || phase === "saved") && !saved.held && st?.card ? <AnswerCard card={st.card} /> : undefined;

  return (
    <Console
      title={`${storeName} · Owner`}
      badge="OWNER"
      strip={strip}
      voiceOn={voice.on}
      onMic={() => { saved.next(); voice.toggle(); }}
      messages={msgs}
      speakers={{ user: "You say", agent: "Soundbox says" }}
      listTitle="Changes to approve"
      list={
        <Lines
          items={items}
          empty={<Empty title="Nothing waiting" text={'Stock in, price changes and restock orders wait here. Say "approve pannu" to save them all.'} />}
        />
      }
      card={card}
      actions={
        phase === "edit" && n > 0 ? (
          <div className="actions">
            <button type="button" className="primary" onClick={() => act("/api/owner/review")}>Approve</button>
            <button type="button" className="ghost" onClick={() => act("/api/owner/undo")}>Undo last</button>
          </div>
        ) : null
      }
      totalLabel={`${n} change${n === 1 ? "" : "s"} · to spend`}
      total={inr(phase === "saved" ? 0 : spend.draft)}
      chips={low.map((p) => (
        <span key={p.sku} className={`chip ${p.stock <= 0 ? "bad" : "warn"}`}>{p.title} · {p.stock <= 0 ? "out" : p.stock}</span>
      ))}
      overlay={overlay}
      idleCaption='Try: "toor dal evlo irukku", "ponni rice 20 kilo vandhuchu", "enna stock kammi", "innaiku sales"'
    />
  );
}

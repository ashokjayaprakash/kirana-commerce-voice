"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/* ---------- Lines: bill lines, owner changes ---------- */

export type LineItem = {
  key: string;
  name: string;
  /** Second line, e.g. "2 × ₹70". */
  meta?: string;
  /** Right-hand amount, already formatted ("₹140", "+20 kg"). */
  amount: string;
  /** "out" is the red out-of-stock tone. */
  tone?: "out";
};

/** Rows with a fresh-in animation for keys that were not on screen before (the class stays, so it plays once). */
export function Lines({ items, empty }: { items: LineItem[]; empty?: React.ReactNode }) {
  const seen = useRef<Set<string> | null>(null);
  const fresh = useRef(new Set<string>());
  if (seen.current === null) seen.current = new Set(); // first render: no animation for rows that were already there
  else
    for (const i of items)
      if (!seen.current.has(i.key)) fresh.current.add(i.key);
  items.forEach((i) => seen.current!.add(i.key));
  if (!items.length) return <>{empty}</>;
  return (
    <ul className="lines">
      {items.map((l) => (
        <li key={l.key} className={`line${l.tone === "out" ? " out" : ""}${fresh.current.has(l.key) ? " fresh" : ""}`}>
          <span className="line-text">
            <span className="line-name">{l.name}</span>
            {l.meta && <span className="line-meta">{l.meta}</span>}
          </span>
          <span className="line-amt">{l.amount}</span>
        </li>
      ))}
    </ul>
  );
}

/** Centered empty state, same look in every view. */
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <b>{title}</b>
      <span>{text}</span>
    </div>
  );
}

/* ---------- AnswerCard: props match the Card type in PLAN.md ---------- */

export type Card = {
  kind?: "item" | "low" | "sales" | "missed";
  title: string;
  big: string;
  sub: string;
  tag?: string;
  tone?: "ok" | "warn" | "bad";
  rows: { label: string; value: string; tone?: "warn" | "bad" }[];
};

export function AnswerCard({ card }: { card: Card }) {
  return (
    <section className="acard fresh" aria-label={card.title}>
      <div className="acard-head">
        <span>{card.title}</span>
        {card.tag && <span className={`tag ${card.tone ?? ""}`}>{card.tag}</span>}
      </div>
      <b className="acard-big">{card.big}</b>
      <span className="acard-sub">{card.sub}</span>
      {card.rows.map((r, i) => (
        <div className="acard-row" key={i}>
          <span>{r.label}</span>
          <span className={r.tone ?? ""}>{r.value}</span>
        </div>
      ))}
    </section>
  );
}

/* ---------- Overlays: they fill the screen / panel the Console puts them in ---------- */

export function ConfirmOverlay(p: {
  title: string;
  lines?: { name: string; amount: string }[];
  totalLabel: string;
  total: string;
  /** Small line under the total, e.g. "₹6,200 + ₹3,330 of ₹15,000 this month". */
  note?: string;
  /** Spend bar: [usedPct, thisPct] of the limit, 0 to 100. */
  bar?: [number, number];
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="ov ov-confirm fresh" role="dialog" aria-label={p.title}>
      <span className="ov-kicker">{p.title}</span>
      <div className="ov-list">
        {p.lines?.map((l, i) => (
          <div className="ov-row" key={i}><span>{l.name}</span><b>{l.amount}</b></div>
        ))}
      </div>
      <div className="ov-box">
        <div className="ov-boxrow"><span>{p.totalLabel}</span><b>{p.total}</b></div>
        {p.bar && (
          <div className="spend" aria-hidden="true">
            <span style={{ width: `${p.bar[0]}%`, background: "var(--ink)" }} />
            <span style={{ width: `${p.bar[1]}%`, background: "var(--accent)" }} />
          </div>
        )}
        {p.note && <span className="ov-note">{p.note}</span>}
      </div>
      <div className="ov-actions">
        <button type="button" className="primary" onClick={p.onYes}>{p.yes}</button>
        <button type="button" className="ghost" onClick={p.onNo}>{p.no}</button>
      </div>
    </div>
  );
}

export function DoneOverlay(p: { big: string; sub: string; children?: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="ov ov-done fresh" role="status" onClick={p.onClose}>
      <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="var(--done-icon)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" /><path d="M7 12.5l3.2 3.2L17 9" />
      </svg>
      <b className="ov-bigtext">{p.big}</b>
      <span className="ov-sub">{p.sub}</span>
      {p.children}
    </div>
  );
}

/** Holds a "done" overlay (Saved, paid) for at least `minMs`: it ends on close, or on the next action once the minimum has passed. */
export function useHold<T>(minMs = 8000) {
  const [held, setHeld] = useState<T | null>(null);
  const at = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = useCallback((v: T) => {
    clear();
    at.current = Date.now();
    setHeld(v);
  }, []);
  /** Explicit close by the user: immediate. */
  const close = useCallback(() => {
    clear();
    setHeld(null);
  }, []);
  /** The next action started: close now, or when the minimum time is up. */
  const next = useCallback(() => {
    if (!at.current || timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setHeld(null);
    }, Math.max(0, at.current + minMs - Date.now()));
  }, [minMs]);
  useEffect(() => clear, []);
  return { held, show, close, next };
}

/** Marigold alert strip (low stock). */
export function AlertBar({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="alertbar fresh" role="alert">
      <span>{children}</span>
      {action}
    </div>
  );
}

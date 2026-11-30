"use client";
import { useEffect, useRef } from "react";
import DeviceFrame from "./DeviceFrame";
import { usePrefs } from "./prefs";
import VoiceStrip, { MicButton, Pipeline, Wave, type StripState } from "./VoiceStrip";
import { TypedInput } from "./parts";

export type Bubble = { id: number; role: string; text: string };

export type ConsoleProps = {
  title: string;
  /** Small pill by the title ("TA · EN", "OWNER"). */
  badge?: string;
  strip: StripState;
  /** True while a voice call is live (mic button shows "stop"). */
  voiceOn: boolean;
  onMic: () => void;
  messages: Bubble[];
  /** Who is speaking, for the soundbox side note. */
  speakers?: { user: string; agent: string };
  /** Heading above the list: "Bill", "Changes to approve". */
  listTitle: string;
  /** Usually <Lines/>, with its empty state. */
  list: React.ReactNode;
  /** Answer card (owner) or anything shown above the list on soundbox and inside the chat on mobile/tablet. */
  card?: React.ReactNode;
  /** Buttons under the list (Bill pannu). */
  actions?: React.ReactNode;
  totalLabel: string;
  total: string;
  /** AlertBar for low stock. Shown in the chat area on mobile/tablet, above the list on soundbox. */
  alert?: React.ReactNode;
  /** QR / Confirm / Done overlay. Covers the soundbox screen, the mobile chat area, or the tablet list panel. */
  overlay?: React.ReactNode;
  /** Tablet header chips (stock levels). */
  chips?: React.ReactNode;
  placeholder: string;
  onSend: (text: string) => void | Promise<void>;
  /** Greeting line shown when there are no messages. */
  idleCaption: string;
};

function Bubbles({ messages }: { messages: Bubble[] }) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages.slice(-5);
  const id = last[last.length - 1]?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [id]);
  return (
    <div className="bubbles" aria-live="polite">
      {last.map((m, i) => (
        <div key={m.id} className={`bubble ${m.role === "user" ? "me" : "bot"}${i === last.length - 1 ? " fresh" : ""}`}>{m.text}</div>
      ))}
      <div ref={end} />
    </div>
  );
}

/** The shared screen: renders the soundbox, mobile or tablet layout from the same props. */
export default function Console(p: ConsoleProps) {
  const { view } = usePrefs();
  const lastMsg = p.messages[p.messages.length - 1];
  const caption = lastMsg?.text ?? p.strip.hint ?? p.idleCaption;
  const sp = p.speakers ?? { user: "Customer says", agent: "Soundbox says" };
  const Total = (
    <div className="total">
      <span>{p.totalLabel}</span>
      <b>{p.total}</b>
    </div>
  );
  const typed = <TypedInput onSend={p.onSend} placeholder={p.placeholder} />;
  const strip = <VoiceStrip strip={p.strip} on={p.voiceOn} onMic={p.onMic} />;

  if (!view) return <div className="stage" aria-busy="true" />;

  if (view === "soundbox") {
    return (
      <div className="stage v-soundbox">
        <div className="sb-row">
          <DeviceFrame
            kind="soundbox"
            top={
              <div className={`sb-light m-${p.strip.mode}`}>
                <MicButton strip={p.strip} on={p.voiceOn} onClick={p.onMic} size={44} />
                <span>{p.strip.word}</span>
              </div>
            }
          >
            <div className="scr">
              <div className="scr-head">
                <b>{p.title}</b>
                {p.badge && <span className="pill">{p.badge}</span>}
              </div>
              <Pipeline stage={p.strip.stage} />
              <div className="scr-body">
                {p.alert}
                {/* small screen: an answer card replaces the list until the next command */}
                {p.card ?? (
                  <>
                    <span className="kicker">{p.listTitle}</span>
                    {p.list}
                    {p.actions}
                  </>
                )}
              </div>
              {Total}
              <div className={`caption m-${p.strip.mode}`}>
                <Wave />
                <span>{caption}</span>
              </div>
              {p.overlay}
            </div>
          </DeviceFrame>
          <aside className="sb-side">
            <span className="kicker">{lastMsg ? (lastMsg.role === "user" ? sp.user : sp.agent) : "Agent is ready"}</span>
            <p className="sb-big" key={lastMsg?.id ?? 0}>{lastMsg ? `“${lastMsg.text}”` : p.idleCaption}</p>
            <div className={`sb-state m-${p.strip.mode}`}><Wave /><b>{p.strip.word}</b></div>
          </aside>
        </div>
        <div className="below">{typed}</div>
      </div>
    );
  }

  if (view === "mobile") {
    return (
      <div className="stage v-mobile">
        <DeviceFrame kind="mobile">
          <div className="scr">
            <div className="m-head">
              <div className="scr-head">
                <b>{p.title}</b>
                {p.badge && <span className="pill">{p.badge}</span>}
                <b className="m-total">{p.total}</b>
              </div>
              <Pipeline stage={p.strip.stage} />
            </div>
            <div className="m-chat">
              {p.alert}
              <div className="m-chat-in">
                <Bubbles messages={p.messages} />
                {p.card}
              </div>
              {p.overlay}
            </div>
            <div className="sheet">
              <div className="sheet-head"><span>{p.listTitle}</span><span>{p.totalLabel}</span></div>
              <div className="sheet-list">{p.list}</div>
              {p.actions}
              {strip}
              {typed}
            </div>
          </div>
        </DeviceFrame>
      </div>
    );
  }

  return (
    <div className="stage v-tablet">
      <DeviceFrame kind="tablet">
        <div className="scr">
          <div className="t-head">
            <b>{p.title}</b>
            {p.badge && <span className="pill">{p.badge}</span>}
            <div className="t-chips">{p.chips}</div>
          </div>
          <div className="t-grid">
            <section className="panel t-list">
              <h2>{p.listTitle}</h2>
              <div className="t-scroll">{p.list}</div>
              {p.actions}
              {Total}
              {p.overlay}
            </section>
            <div className="t-voice">
              <div className="t-pipe"><Pipeline stage={p.strip.stage} /></div>
              {p.alert}
              <div className="t-chat">
                <Bubbles messages={p.messages} />
                {p.card}
              </div>
              <div className={`t-mic m-${p.strip.mode}`}>
                {strip}
              </div>
              {typed}
            </div>
          </div>
        </div>
      </DeviceFrame>
    </div>
  );
}

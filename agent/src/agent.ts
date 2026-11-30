import { defineAgent, llm, voice, type JobContext } from "@livekit/agents";
import { z } from "zod";
import { api, postReply } from "./api.js";
import { shop } from "./config.js";
import * as sarvam from "@livekit/agents-plugin-sarvam";
import { LanguageBase } from "./language.js";
import { buildModels } from "./models.js";

const toolRules = `${shop.brand.counterPersona}

Tools: for any item the shopper names or asks about, call check_stock first (never guess stock or price).
- one clear match in stock: call add_to_bill at once with its sku and qty (1 unless the shopper says a count; qty is a count, never a size), then confirm briefly with the new total from the tool result ("Marie biscuits போட்டுட்டேன், total ₹40"). Never ask "add pannatuma / add kar doon?" for a clear available item.
- many matches: read the options with prices and ask which one. Add nothing yet.
- none / out of stock: say it is not available, offer the substitute with its price if there is one, and add the substitute only after the shopper says yes. Never log anything yourself: check_stock logs missed asks automatically. When the result says notStocked, just say the shop does not carry it.
- nearMatches in the result: the item was not matched exactly. Read the nearMatches with prices and ask which one the shopper means, then call check_stock again with the exact title.
- "bill pannu" / that's all: call show_bill_qr. The customer pays with the button on the page; do not confirm payment. If show_bill_qr returns an error, say the bill is empty and ask what they want.
- Owner asks to restock: start_restock, then when they agree approve_restock with the runId.
Quote prices and totals only exactly as returned by a tool; never add prices up yourself. Never say an item was added unless a tool result says so. Reply in one short sentence, about 12 words at most, key number first. Never tell the shopper a stock count or how many are left, in any language: say only that it is available, with its price ("Chakra Gold tea 250 g, ₹150"); if out of stock say it is not available and offer the substitute. Bill status: give only the total and item count; the total comes only from the "Current bill" note or a tool result, never invent it. Pass item names to check_stock in English letters. Call check_stock with the product name only (e.g. "Aashirvaad atta", "Horlicks"), once per product; never pass yes/no words, fillers or the whole sentence.`;

/** Counter prompt: the shared rules plus the reply rule of the current base language. */
const counterInstructions = (lang: string) => `${toolRules}\n${shop.voice.languages[lang].reply} Answer in the language and mixing the shopper uses.`;

const tools: llm.ToolContextLike = {
  check_stock: llm.tool({
    description: "Look up an item the shopper named: matches with price and stock.",
    parameters: z.object({ item: z.string() }),
    execute: async ({ item }) => api("GET", `/api/counter/stock?q=${encodeURIComponent(item)}`),
  }),
  add_to_bill: llm.tool({
    description: "Add an item to the bill (sets the line quantity).",
    parameters: z.object({ sku: z.string(), qty: z.number().int().min(1) }),
    execute: async ({ sku, qty }) => api("POST", "/api/counter/bill/lines", { sku, qty }),
  }),
  update_line: llm.tool({
    description: "Change a bill line's quantity; qty 0 removes it.",
    parameters: z.object({ sku: z.string(), qty: z.number().int().min(0) }),
    execute: async ({ sku, qty }) => api("POST", "/api/counter/bill/lines", { sku, qty }),
  }),
  get_bill: llm.tool({
    description: "Show the bill and its total.",
    execute: async () => api("GET", "/api/counter/bill"),
  }),
  show_bill_qr: llm.tool({
    description: "The shopper asked for the bill: show the UPI QR on the counter. The customer pays on the page.",
    execute: async () => api("POST", "/api/counter/checkout"),
  }),
  start_restock: llm.tool({
    description: "Owner asked to restock: start a restock run with the distributors.",
    execute: async () => api("POST", "/api/merchant/restock"),
  }),
  approve_restock: llm.tool({
    description: "Owner approved the proposed restock run.",
    parameters: z.object({ runId: z.string() }),
    execute: async ({ runId }) => api("POST", `/api/merchant/restock/${encodeURIComponent(runId)}/approve`),
  }),
};

const ownerInstructions = `${shop.brand.persona.split(" Never greet")[0]}

You are talking to the shop owner now, not a shopper. Call the owner "anna". Reply in short Tamil-script sentences, keeping item names, numbers, stock, price, bill and approve in English letters. Do not greet: the owner was already greeted.
Tools:
- Questions ("evlo irukku", low stock, today's sales): call check_item, low_stock or sales_today and answer at once from the result.
- Changes: add_stock (stock arrived), set_price, restock. Never ask "add pannatuma?" or for confirmation before them: just call the tool and say it briefly ("Sari, +20 potten."). They only go to a draft list; nothing is saved yet. Never say a change was noted, added or saved until the tool result shows it in changes. Stock that arrived ("vandhuchu", "vandhuruchu", "came") is add_stock; restock means ordering from distributors. An out-of-stock item can still get stock added. If an item has several matches, ask which one.
- "enna kettaanga" / missed asks: call missed_asks and answer from the result.
- "thappu" / mistake: undo_change.
- When the owner says approve / save / mudinjuchu / that's all: call review_changes and read out its short readBack only (count and spend, e.g. "3 changes, ₹3,330. Approve?"). Only after the owner says yes to that, call approve_changes. If they say vendam, call cancel_review.
- If the owner already says "approve all" or "save all", that is the yes: call review_changes then approve_changes straight away, without asking again.
Never invent numbers; quote only what a tool returned. Never say something is saved unless approve_changes succeeded. Reply in one short sentence, about 12 words at most, key number first. For sales or status questions give only the total and bill count; give more only if the owner asks. Pass item names to tools in English letters.`;

const ownerTools: llm.ToolContextLike = {
  check_item: llm.tool({
    description: "Look up an item for the owner: stock, days left, price.",
    parameters: z.object({ item: z.string() }),
    execute: async ({ item }) => api("GET", `/api/owner/item?q=${encodeURIComponent(item)}`),
  }),
  low_stock: llm.tool({
    description: "Items that are running low or out.",
    execute: async () => api("GET", "/api/owner/low"),
  }),
  sales_today: llm.tool({
    description: "Today's sales: total, bills, top items.",
    execute: async () => api("GET", "/api/owner/sales"),
  }),
  missed_asks: llm.tool({
    description: "Items shoppers asked for and did not get in the last 7 days.",
    execute: async () => api("GET", "/api/owner/missed"),
  }),
  add_stock: llm.tool({
    description: "Stock arrived: add qty to an item by its name (draft only, saved on approve). Works for out-of-stock items too.",
    parameters: z.object({ item: z.string(), qty: z.number().min(0.01) }),
    execute: async ({ item, qty }) => api("POST", "/api/owner/changes", { kind: "stock", item, qty }),
  }),
  set_price: llm.tool({
    description: "Change an item's price by its name (draft only, saved on approve).",
    parameters: z.object({ item: z.string(), price: z.number().min(0) }),
    execute: async ({ item, price }) => api("POST", "/api/owner/changes", { kind: "price", item, price }),
  }),
  undo_change: llm.tool({
    description: "Remove a draft line by id, or the last one.",
    parameters: z.object({ id: z.number().int().optional() }),
    execute: async ({ id }) => api("POST", "/api/owner/undo", id === undefined ? {} : { id }),
  }),
  restock: llm.tool({
    description: "Start a restock run with the distributors and add it to the draft.",
    execute: async () => api("POST", "/api/owner/changes", { kind: "restock" }),
  }),
  review_changes: llm.tool({
    description: "Owner is done: get the read-back of all draft changes. Read out only the short readBack (count and spend).",
    execute: async () => api("POST", "/api/owner/review"),
  }),
  approve_changes: llm.tool({
    description: "Save all draft changes. After the owner said yes to the read-back, or said approve all or save all.",
    execute: async () => api("POST", "/api/owner/approve"),
  }),
  cancel_review: llm.tool({
    description: "Owner said no to the read-back: go back to editing; drafts are kept.",
    execute: async () => api("POST", "/api/owner/cancel"),
  }),
};

/** Same agent, with every spoken reply also posted to the counter page (or the owner page). */
class CounterAgent extends voice.Agent {
  protected replyPath = "/api/counter/reply";

  constructor(opts: { instructions: string; tools: llm.ToolContextLike } = { instructions: counterInstructions(shop.voice.language), tools }) {
    super(opts);
  }

  override async ttsNode(text: ReadableStream<string> | AsyncIterable<string>, settings: voice.ModelSettings) {
    const source =
      text instanceof ReadableStream
        ? text
        : new ReadableStream<string>({
            async start(out) {
              for await (const chunk of text) out.enqueue(chunk);
              out.close();
            },
          });
    let reply = "";
    const tap = new TransformStream<string, string>({
      transform: (chunk, out) => {
        reply += chunk;
        out.enqueue(chunk);
      },
      flush: () => postReply("agent", reply, this.replyPath),
    });
    return voice.Agent.default.ttsNode(this, source.pipeThrough(tap), settings);
  }

  override async onUserTurnCompleted(ctx: llm.ChatContext, msg: llm.ChatMessage) {
    const said = (msg.textContent ?? "").trim();
    if (!said) throw new voice.StopResponse();
    postReply("user", said, this.replyPath);
    const note = await this.catalogFacts(said);
    if (note) ctx.addMessage({ role: "system", content: note });
  }

  /** Counter only: catalog facts for the products named in this sentence, so the model cannot invent items or prices. */
  protected async catalogFacts(said: string): Promise<string | null> {
    const res = await api("GET", `/api/counter/lookup?text=${encodeURIComponent(said)}`, undefined, 800);
    const fact = (f: { title: string; price: number }) => `${f.title} ₹${f.price}`;
    const lines: string[] = (res?.mentioned ?? []).map((m: any) =>
      m.available
        ? `${fact(m)}: available.`
        : `${m.title}: not available.${m.substitute ? ` Substitute: ${fact(m.substitute)}, available.` : ""}`,
    );
    if (!lines.length && res?.candidates?.length) lines.push(`Candidates (ask which one): ${res.candidates.map(fact).join("; ")}.`);
    const b = res?.bill;
    const billLine = b
      ? b.lines?.length
        ? `Current bill: ${b.lines.length} items: ${b.lines.map((l: any) => `${l.title} x${l.qty} ₹${l.lineTotal}`).join(", ")}; total ₹${b.total}. Quote only this total.`
        : "Current bill: empty (total ₹0). Quote only this total; say the bill is empty."
      : "";
    const facts = lines.length ? `Catalog facts for this turn (use only these; never mention other products or prices): ${lines.join(" ")}` : "";
    return facts || billLine ? [facts, billLine].filter(Boolean).join(" ") : null;
  }
}

class OwnerAgent extends CounterAgent {
  protected override replyPath = "/api/owner/reply";

  protected override async catalogFacts() {
    return null;
  }

  constructor() {
    super({ instructions: ownerInstructions, tools: ownerTools });
  }
}

/** Counter only: each final transcript carries the detected language; the sticky base drives the voice, the prompt and the page tag. */
function followShopperLanguage(session: voice.AgentSession, agent: voice.Agent, tts: sarvam.TTS, me?: { setAttributes: (a: Record<string, string>) => Promise<void> }) {
  const lang = new LanguageBase(Object.keys(shop.voice.languages), shop.voice.language);
  const publish = () => void me?.setAttributes({ "kirana.lang": lang.base }).catch(() => {});
  publish();
  session.on(voice.AgentSessionEventTypes.UserInputTranscribed, (ev) => {
    if (!ev.isFinal) return;
    const before = lang.base;
    if (lang.observe(ev.language) === before) return;
    tts.updateOptions({ targetLanguageCode: lang.base as sarvam.TTSLanguages, speaker: shop.voice.languages[lang.base].speaker });
    void agent.updateInstructions(counterInstructions(lang.base));
    publish();
  });
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ctx.connect();
    const owner = (ctx.room.name ?? ctx.job.room?.name ?? "").startsWith("owner-");
    const m = buildModels(owner);
    const session = new voice.AgentSession({
      stt: m.stt,
      llm: m.llm,
      tts: m.tts,
      turnHandling: {
        // onUserTurnCompleted adds catalog facts to the chat context, so the LLM must not start before it
        preemptiveGeneration: { enabled: false },
        turnDetection: "stt",
        endpointing: { minDelay: shop.voice.turn.endpointingMs },
        interruption: { minDuration: shop.voice.turn.interruptMinMs, minWords: shop.voice.turn.interruptMinWords },
      },
    });
    const greeting = owner ? (shop.voice.ownerGreeting ?? "Vanakkam anna. Enna paakkanum?") : shop.voice.greeting;
    const agent = owner ? new OwnerAgent() : new CounterAgent();
    await session.start({ agent, room: ctx.room });
    if (!owner) followShopperLanguage(session, agent, m.tts, ctx.room.localParticipant);
    session.say(greeting); // ttsNode posts it to the page once
  },
});

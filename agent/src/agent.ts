import { defineAgent, llm, voice, type JobContext } from "@livekit/agents";
import { z } from "zod";
import { api, postReply } from "./api.js";
import { shop } from "./config.js";
import { buildModels } from "./models.js";

const instructions = `${shop.brand.persona}

Tools: for any item the shopper names or asks about, call check_stock first (never guess stock or price).
- one match in stock: call add_to_bill with its sku and qty (1 unless the shopper says a count; qty is a count, never a size).
- many matches: read the options with prices and ask which one. Add nothing yet.
- none / out of stock: say so, offer the substitute with its price if there is one, and call log_lost_sale.
- "bill pannu" / that's all: call show_bill_qr. The customer pays with the button on the page; do not confirm payment.
- Owner asks to restock: start_restock, then when they agree approve_restock with the runId.
Quote prices and totals only exactly as returned by a tool; never add prices up yourself. Never say an item was added unless a tool result says so. Keep replies to one or two short sentences. Pass item names to check_stock in English letters.`;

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
  log_lost_sale: llm.tool({
    description: "Record a sale lost because the item was out of stock or not carried.",
    parameters: z.object({ text: z.string(), sku: z.string().optional(), qty: z.number().int().min(1).default(1) }),
    execute: async (args) => api("POST", "/api/counter/lost-sale", args),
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
- Changes: add_stock (stock arrived), set_price, restock. They only go to a draft list; nothing is saved yet. Say what you noted. If an item has several matches, ask which one.
- "thappu" / mistake: undo_change.
- When the owner says approve / that's all: call review_changes, read its readBack text out and ask "approve pannatuma?".
- Only after the owner says yes to that read-back, call approve_changes. If they say vendam, call cancel_review.
Never invent numbers; quote only what a tool returned. Never say something is saved unless approve_changes succeeded. Keep replies to one or two short sentences. Pass item names to tools in English letters.`;

const resolveSku = async (item: string): Promise<{ sku?: string; [k: string]: unknown }> => {
  const r = await api("GET", `/api/counter/stock?q=${encodeURIComponent(item)}`);
  if (r.error) return { error: r.error };
  const matches: any[] = r.matches ?? [];
  if (matches.length === 1) return { sku: matches[0].sku as string };
  return { ask: matches.length ? "Several matches: ask the owner which one." : "No item found.", matches };
};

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
  add_stock: llm.tool({
    description: "Stock arrived: add qty to an item (draft only, saved on approve). Give sku, or item name.",
    parameters: z.object({ sku: z.string().optional(), item: z.string().optional(), qty: z.number().min(0.01) }),
    execute: async ({ sku, item, qty }) => {
      const r = sku ? { sku } : await resolveSku(item ?? "");
      if (!r.sku) return r;
      return api("POST", "/api/owner/changes", { kind: "stock", sku: r.sku, qty });
    },
  }),
  set_price: llm.tool({
    description: "Change an item's price (draft only, saved on approve). Give sku, or item name.",
    parameters: z.object({ sku: z.string().optional(), item: z.string().optional(), price: z.number().min(0) }),
    execute: async ({ sku, item, price }) => {
      const r = sku ? { sku } : await resolveSku(item ?? "");
      if (!r.sku) return r;
      return api("POST", "/api/owner/changes", { kind: "price", sku: r.sku, price });
    },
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
    description: "Owner is done: get the read-back of all draft changes. Read it out and ask approve pannatuma?",
    execute: async () => api("POST", "/api/owner/review"),
  }),
  approve_changes: llm.tool({
    description: "Save all draft changes. Only after the owner said yes to the read-back.",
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

  constructor(opts: { instructions: string; tools: llm.ToolContextLike } = { instructions, tools }) {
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

  override async onUserTurnCompleted(_ctx: llm.ChatContext, msg: llm.ChatMessage) {
    const said = (msg.textContent ?? "").trim();
    if (!said) throw new voice.StopResponse();
    postReply("user", said, this.replyPath);
  }
}

class OwnerAgent extends CounterAgent {
  protected override replyPath = "/api/owner/reply";

  constructor() {
    super({ instructions: ownerInstructions, tools: ownerTools });
  }
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ctx.connect();
    const m = buildModels();
    const session = new voice.AgentSession({
      stt: m.stt,
      llm: m.llm,
      tts: m.tts,
      turnHandling: {
        turnDetection: "stt",
        endpointing: { minDelay: shop.voice.turn.endpointingMs },
        interruption: { minDuration: shop.voice.turn.interruptMinMs, minWords: shop.voice.turn.interruptMinWords },
      },
    });
    const owner = (ctx.room.name ?? ctx.job.room?.name ?? "").startsWith("owner-");
    const greeting = owner ? (shop.voice.ownerGreeting ?? "Vanakkam anna. Enna paakkanum?") : shop.voice.greeting;
    await session.start({ agent: owner ? new OwnerAgent() : new CounterAgent(), room: ctx.room });
    session.say(greeting);
    postReply("agent", greeting, owner ? "/api/owner/reply" : "/api/counter/reply");
  },
});

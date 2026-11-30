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

/** Same agent, with every spoken reply also posted to the counter page. */
class CounterAgent extends voice.Agent {
  constructor() {
    super({ instructions, tools });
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
      flush: () => postReply("agent", reply),
    });
    return voice.Agent.default.ttsNode(this, source.pipeThrough(tap), settings);
  }

  override async onUserTurnCompleted(_ctx: llm.ChatContext, msg: llm.ChatMessage) {
    const said = (msg.textContent ?? "").trim();
    if (!said) throw new voice.StopResponse();
    postReply("user", said);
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
    await session.start({ agent: new CounterAgent(), room: ctx.room });
    session.say(shop.voice.greeting);
    postReply("agent", shop.voice.greeting);
  },
});

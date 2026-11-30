export type Trend = "rising" | "falling" | "stable" | "unknown";

/** Last purchase price against the first; within +-bandPct percent is stable. */
export function priceTrend(prices: number[], bandPct: number): Trend {
  if (prices.length < 2 || !prices[0]) return "unknown";
  const ch = ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100;
  return ch > bandPct ? "rising" : ch < -bandPct ? "falling" : "stable";
}

export const daysLeft = (stock: number, avg: number) => (avg > 0 ? stock / avg : Infinity);

export type Offer = {
  distributor: string;
  name: string;
  kind: "normal" | "truck";
  price: number; // negotiated unit price
  days: number;
  free: number;
  effective: number; // unit price after free units
};

export function decide(offers: Offer[], left: number, trend: Trend) {
  if (!offers.length) return { offer: null as Offer | null, reason: "No distributor has stock." };
  const byPrice = (a: Offer, b: Offer) => a.effective - b.effective || a.days - b.days;
  const byDays = (a: Offer, b: Offer) => a.days - b.days || a.effective - b.effective;
  const timely = offers.filter((o) => o.days <= left);
  if (left <= 0) {
    const o = [...offers].sort(byDays)[0];
    return { offer: o, reason: `Out of stock: fastest delivery (${o.name}, ${o.days} day${o.days > 1 ? "s" : ""}).` };
  }
  if (!timely.length) {
    const o = [...offers].sort(byDays)[0];
    return { offer: o, reason: `Only ${left.toFixed(1)} days of stock: fastest available (${o.name}, ${o.days}d).` };
  }
  const o = [...timely].sort(byPrice)[0];
  const cheapestNow = [...timely].filter((x) => x.kind === "normal").sort(byPrice)[0];
  if (trend === "falling" && o.kind === "truck")
    return { offer: o, reason: `Price is falling: wait for the cheaper truck (${o.days}d, you have ${left.toFixed(1)} days).` };
  if (trend === "rising")
    return { offer: o, reason: `Price is rising: buy now from ${o.name}, cheapest that arrives in ${o.days}d (stock lasts ${left.toFixed(1)}d).` };
  if (trend === "falling")
    return { offer: o, reason: `Price is falling, but waiting is not cheaper: ${o.name} at the bargained price, ${o.days}d.` };
  return { offer: o, reason: `Cheapest that arrives in time: ${o.name}, ${o.days}d (stock lasts ${left.toFixed(1)}d)${cheapestNow && cheapestNow !== o ? "" : ""}.` };
}

/** Take the bulk upsell only when current stock will not last the reorder window. */
export function decideUpsell(left: number, reorderDays: number) {
  return left < reorderDays
    ? { take: true, reason: `Only ${left.toFixed(1)} days of stock: take the bulk offer.` }
    : { take: false, reason: `Declined: ${Number.isFinite(left) ? left.toFixed(0) : "plenty of"} days of stock already.` };
}

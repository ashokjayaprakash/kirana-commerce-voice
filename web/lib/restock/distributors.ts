import chennai from "../../../data/distributors/chennai-wholesale.json";
import balaji from "../../../data/distributors/sri-balaji.json";
import agent from "../../../data/merchant-agent.json";

export type DistItem = {
  listPrice: number;
  floorPrice: number;
  deliveryDays: number;
  stock: number;
  scheme?: string;
  truckPrice?: number;
  truckDays?: number;
};
export type Distributor = {
  id: string;
  name: string;
  kind: string;
  persona: string;
  terms: string;
  poNeedsApproval: boolean;
  items: Record<string, DistItem>;
  upsell?: { sku: string; qty: number; listPrice: number; discountPct: number };
};

const all: Distributor[] = [chennai as Distributor, balaji as Distributor];
export const distributors = all;
export const getDistributor = (id: string) => all.find((d) => d.id === id);
export const merchantAgent = agent;

/** "1 free per 10" -> free units for an order of qty. */
export function freeQty(scheme: string | undefined, qty: number) {
  const m = scheme?.match(/(\d+)\s*free\s*per\s*(\d+)/i);
  return m ? Math.floor(qty / Number(m[2])) * Number(m[1]) : 0;
}

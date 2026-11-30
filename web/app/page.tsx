import { shop } from "@/lib/shop";
import { keys } from "@/lib/keys";

export const dynamic = "force-dynamic";

export default function Home() {
  const k = keys();
  return (
    <>
      <h1>{shop.brand.storeName}</h1>
      <p>Voice counter, merchant restock agent and distributor consoles.</p>
      {!k.sarvam && <div className="banner">Voice key not set: typed counter still works.</div>}
      {!k.livekit && <div className="banner">LiveKit key not set: voice calls are off.</div>}
      <a className="card" href="/counter">Counter (shopper bill)</a>
      <a className="card" href="/merchant">Merchant (stock and restock)</a>
      <a className="card" href="/distributor/sri-balaji">Distributor: Sri Balaji</a>
      <a className="card" href="/distributor/chennai-wholesale">Distributor: Chennai Wholesale</a>
    </>
  );
}

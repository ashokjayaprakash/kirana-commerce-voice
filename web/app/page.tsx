import { shop } from "@/lib/shop";
import { keys } from "@/lib/keys";

export const dynamic = "force-dynamic";

export default function Home() {
  const k = keys();
  return (
    <div className="home">
      <h1>{shop.brand.storeName}</h1>
      <p className="lead">Speak or type in Tamil and English. The shop bills, watches stock and restocks.</p>
      {!k.sarvam && <div className="banner">Voice key not set: typing still works everywhere.</div>}
      {!k.livekit && <div className="banner">LiveKit key not set: the mic button stays off.</div>}
      <a className="card" href="/counter">Counter: the shopper&apos;s bill</a>
      <a className="card" href="/owner">Owner: ask about stock, change stock and prices, restock</a>
      <a className="card" href="/browse">Browse: stock and today&apos;s bills as tables</a>
      <p className="home-foot">
        <span>Distributor consoles:</span>
        <a href="/distributor/sri-balaji">Sri Balaji</a>
        <a href="/distributor/chennai-wholesale">Chennai Wholesale</a>
      </p>
    </div>
  );
}

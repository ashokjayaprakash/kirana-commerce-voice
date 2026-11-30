import CounterClient from "./counter-client";
import { shop } from "@/lib/shop";

export const metadata = { title: `Counter | ${shop.brand.storeName}` };

export default function Page() {
  return <CounterClient storeName={shop.brand.storeName} upiVpa={shop.store.upiVpa} />;
}

import OwnerClient from "./owner-client";
import { shop } from "@/lib/shop";

export const metadata = { title: `Owner | ${shop.brand.storeName}` };

export default function Page() {
  return <OwnerClient storeName={shop.brand.storeName} />;
}

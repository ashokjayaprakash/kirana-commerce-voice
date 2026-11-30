import BrowseClient from "./browse-client";
import { shop } from "@/lib/shop";

export const metadata = { title: `Browse | ${shop.brand.storeName}` };

export default function Page() {
  return <BrowseClient />;
}

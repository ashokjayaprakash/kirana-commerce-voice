import QRCode from "qrcode";
import { shop } from "./shop";

export async function upiFor(billId: number, total: number) {
  const url = `upi://pay?pa=${shop.store.upiVpa}&pn=${encodeURIComponent(shop.brand.storeName)}&am=${Math.round(total)}&cu=INR&tn=${encodeURIComponent("Bill " + billId)}`;
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 260, color: { dark: shop.brand.colors.primary } });
  return { url, qrDataUrl };
}

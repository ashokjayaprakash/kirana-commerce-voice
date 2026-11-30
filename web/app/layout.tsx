import "./globals.css";
import { shop } from "@/lib/shop";

export const metadata = { title: shop.brand.storeName, description: "Tamil-English voice counter for a kirana shop" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{ ["--primary" as string]: shop.brand.colors.primary, ["--accent" as string]: shop.brand.colors.accent }}
      >
        <header className="top">
          <a href="/">{shop.brand.storeName}</a>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}

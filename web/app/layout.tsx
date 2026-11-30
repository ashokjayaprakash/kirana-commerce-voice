import "./globals.css";
import "./ui/ui.css";
import { Inter, Space_Grotesk } from "next/font/google";
import { shop } from "@/lib/shop";
import ShellBar from "./ui/ShellBar";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });

export const metadata = { title: shop.brand.storeName, description: "Tamil-English voice counter for a kirana shop" };

// Default theme from shop.json brand.theme when present, else day.
const brandTheme = (shop.brand as { theme?: string }).theme;
const fallback = ["day", "night", "classic"].includes(brandTheme ?? "") ? brandTheme : "day";

// Runs before first paint so the page never flashes the wrong theme: ?theme= wins, then the saved choice, then the default.
const themeScript = `(function(){var d=${JSON.stringify(fallback)},k=["day","night","classic"],t=d;try{var q=new URLSearchParams(location.search).get("theme"),s=localStorage.getItem("theme");t=k.indexOf(q)>=0?q:k.indexOf(s)>=0?s:d}catch(e){}document.documentElement.setAttribute("data-theme",t)})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme={fallback} className={`${inter.variable} ${grotesk.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ShellBar storeName={shop.brand.storeName} />
        <main>{children}</main>
      </body>
    </html>
  );
}

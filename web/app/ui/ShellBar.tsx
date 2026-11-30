"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { THEMES, VIEWS, usePrefs } from "./prefs";

const MODES = [
  { href: "/counter", label: "Counter" },
  { href: "/owner", label: "Owner" },
  { href: "/browse", label: "Browse" },
];

/** Top bar shared by every screen: store name, mode links, view switcher, and a menu with the theme and reset. */
export default function ShellBar({ storeName }: { storeName: string }) {
  const path = usePathname() ?? "/";
  const { theme, view, setTheme, setView } = usePrefs();
  const [menu, setMenu] = useState(false);
  const showView = path.startsWith("/counter") || path.startsWith("/owner");

  async function reset() {
    setMenu(false);
    const url = path.startsWith("/owner") ? "/api/owner/reset" : "/api/counter/reset";
    if (!confirm("Reset demo data? Stock, bills and messages go back to the start.")) return;
    await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {});
    location.reload();
  }

  return (
    <header className="shellbar">
      <a className="shellbar-name" href="/">{storeName}</a>
      <nav className="shellbar-modes" aria-label="Mode">
        {MODES.map((m) => (
          <a key={m.href} href={m.href} aria-current={path.startsWith(m.href) ? "page" : undefined}>{m.label}</a>
        ))}
      </nav>
      <div className="shellbar-tools">
        {showView && (
          <div className="seg" role="group" aria-label="Device view">
            {VIEWS.map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>
            ))}
          </div>
        )}
        <div className="shellbar-menu">
          <button type="button" className="seg-btn" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
          {menu && (
            <div className="shellbar-pop">
              <div className="seg" role="group" aria-label="Theme">
                {THEMES.map((t) => (
                  <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>{t}</button>
                ))}
              </div>
              {showView && <button type="button" onClick={reset}>Reset data</button>}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

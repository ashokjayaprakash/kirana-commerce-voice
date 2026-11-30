"use client";
import { useCallback, useEffect, useState } from "react";

export type Theme = "day" | "night" | "classic";
export type View = "soundbox" | "mobile" | "tablet";
export const THEMES: Theme[] = ["day", "night", "classic"];
export const VIEWS: View[] = ["soundbox", "mobile", "tablet"];

const EVENT = "kirana-prefs";
const isTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);
const isView = (v: unknown): v is View => VIEWS.includes(v as View);

function stored(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function query(key: string) {
  try { return new URLSearchParams(location.search).get(key); } catch { return null; }
}
/** Drop ?theme= / ?view= once the person picks from the switcher, so the choice wins. */
function stripQuery(key: string) {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has(key)) return;
    u.searchParams.delete(key);
    history.replaceState(null, "", u.pathname + u.search + u.hash);
  } catch {}
}

function readTheme(): Theme {
  const q = query("theme"), s = stored("theme"), d = document.documentElement.dataset.theme;
  return isTheme(q) ? q : isTheme(s) ? s : isTheme(d) ? d : "day";
}
function readView(): View {
  const q = query("view"), s = stored("view");
  if (isView(q)) return q;
  if (isView(s)) return s;
  return window.innerWidth >= 900 ? "tablet" : "mobile";
}

/** Theme + view, shared by every component through a window event. view is null until the client has measured. */
export function usePrefs() {
  const [theme, setThemeState] = useState<Theme>("day");
  const [view, setViewState] = useState<View | null>(null);

  useEffect(() => {
    const sync = () => {
      setThemeState(readTheme());
      setViewState(readView());
    };
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  const setTheme = useCallback((t: Theme) => {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch {}
    stripQuery("theme");
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const setView = useCallback((v: View) => {
    try { localStorage.setItem("view", v); } catch {}
    stripQuery("view");
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { theme, view, setTheme, setView };
}

/** Indian digit grouping: 1450 -> ₹1,450, 125000 -> ₹1,25,000. */
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

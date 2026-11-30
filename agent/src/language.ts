/**
 * Sticky reply language for one call. observe(code) takes the language detected on a shopper turn and returns the base.
 * - The first non-English turn sets the base; two English turns first make it English.
 * - English never changes an existing base.
 * - A different non-English language takes over only after two turns in a row.
 * - Missing or unsupported codes change nothing.
 */
export class LanguageBase {
  base: string;
  private fixed = false;
  private enTurns = 0;
  private cand = "";
  private candTurns = 0;

  constructor(private supported: string[], fallback: string) {
    this.base = fallback;
  }

  static code(raw?: string | null) {
    const p = (raw ?? "").trim().toLowerCase().split(/[-_]/)[0];
    return p && p !== "unknown" ? `${p}-IN` : "";
  }

  observe(raw?: string | null) {
    const c = LanguageBase.code(raw);
    if (!c || !this.supported.includes(c)) return this.base;
    if (c === "en-IN") {
      this.clear();
      if (!this.fixed && ++this.enTurns >= 2) this.set(c);
    } else if (!this.fixed) {
      this.set(c);
    } else if (c === this.base) {
      this.clear();
    } else {
      this.candTurns = c === this.cand ? this.candTurns + 1 : 1;
      this.cand = c;
      if (this.candTurns >= 2) this.set(c);
    }
    return this.base;
  }

  private clear() {
    this.cand = "";
    this.candTurns = 0;
  }

  private set(c: string) {
    this.base = c;
    this.fixed = true;
    this.clear();
  }
}

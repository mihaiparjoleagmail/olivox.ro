// Folosit in admin si in panoul distribuitorului (Cosuri abandonate).

/**
 * „Deschide pagina” din Coșuri abandonate: pagina produsului, simplă — fără precompletare și
 * fără parametrii clientului (pentru coșul refăcut e „Vezi coșul abandonat”). Coșul lăsat în
 * /cos duce la pagina primului produs din coș.
 */
export function paginaProdusHref(f: { url?: string | null; snapshot?: unknown }): string | null {
  const curat = (raw: unknown): string | null => {
    if (typeof raw !== "string" || !raw) return null;
    try {
      const p = new URL(raw, "https://x.invalid").pathname;
      return p.startsWith("/") && !p.startsWith("//") ? p : null;
    } catch {
      return null;
    }
  };
  const eCos = (p: string) => p === "/cos" || p.endsWith("/cos") || p.endsWith("/cos/");
  const p = curat(f.url);
  if (p && !eCos(p)) return p;
  const s = (f.snapshot && typeof f.snapshot === "object" ? f.snapshot : {}) as Record<string, unknown>;
  for (const k of ["cart_full", "cart_items_full", "items", "cart_items"]) {
    const arr = s[k];
    if (!Array.isArray(arr) || !arr.length) continue;
    const it = (arr[0] || {}) as Record<string, unknown>;
    for (const c of ["page_path", "pagePath", "product_url", "productUrl", "url", "href"]) {
      const q = curat(it[c]);
      if (q && !eCos(q)) return q;
    }
  }
  return null;
}

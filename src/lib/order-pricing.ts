import { supabaseAdmin as supabase } from "./supabase-admin";
import { displayPrice, lineTotal } from "./price";
import { computeCartTotals, MAX_CART_ITEMS, normalizeQuantity, type CartTotals, type ShippingRules } from "./cart";

export { MAX_QUANTITY, normalizeQuantity } from "./cart";

/** Diferenta acceptata intre totalul trimis de browser si cel calculat (rotunjiri). */
export const TOLERANTA_RON = 1;

/**
 * Valoarea produselor dintr-o comanda de UN produs (formularul vechi), recalculata
 * pe server din baza de date: pretul din `products`, rotunjit in sus prin
 * `lineTotal` (vezi @/lib/price), inmultit cu cantitatea.
 *
 * Intoarce null daca produsul nu se gaseste — atunci ruta ramane la valoarea
 * trimisa de formular, ca sa nu pierdem comanda.
 */
export async function recalcProductsValue(
  productId: unknown,
  quantity: number
): Promise<{ productsValue: number; name: string; slug: string } | null> {
  const id = Number(productId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const { data, error } = await supabase
    .from("products")
    .select("id, name, slug, price")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const productsValue = lineTotal(data.price, quantity);
  if (productsValue <= 0) return null;
  return { productsValue, name: String(data.name || ""), slug: String(data.slug || "") };
}

/** Un rand al comenzii din cos, cu pretul si numele luate din baza de date. */
export interface ServerCartLine {
  product_id: number;
  product_slug: string;
  product_name: string;
  /** Pretul unitar afisat (intreg). */
  unit_price: number;
  quantity: number;
  /** unit_price x quantity. */
  line_total: number;
  image_url: string;
  page_path: string;
}

export type ServerCartResult =
  | { ok: false; error: string; missing?: number[] }
  | { ok: true; lines: ServerCartLine[]; totals: CartTotals };

/**
 * Recalculeaza tot cosul: fiecare pret din DB x cantitate, apoi transportul O
 * SINGURA DATA, dupa valoarea tuturor produselor (computeCartTotals, aceeasi
 * functie ca in browser).
 */
export async function recalcCart(rawItems: unknown, rules: ShippingRules): Promise<ServerCartResult> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return { ok: false, error: "Coșul este gol." };
  const items = rawItems.slice(0, MAX_CART_ITEMS).map((r) => {
    const it = (r || {}) as Record<string, unknown>;
    return {
      id: Number(it.product_id),
      quantity: normalizeQuantity(it.quantity),
      image: typeof it.image_url === "string" ? it.image_url.slice(0, 500) : "",
      pagePath: typeof it.page_path === "string" ? it.page_path.slice(0, 300) : "",
      name: typeof it.product_name === "string" ? it.product_name.slice(0, 300) : "",
    };
  });
  if (items.some((it) => !Number.isFinite(it.id) || it.id <= 0)) return { ok: false, error: "Coșul conține un produs necunoscut." };

  const ids = [...new Set(items.map((it) => it.id))];
  const { data, error } = await supabase
    .from("products")
    .select("id, name, slug, price, stock_status")
    .in("id", ids);
  if (error) throw error;
  const db = new Map((data || []).map((p) => [Number(p.id), p]));

  const missing = items.filter((it) => {
    const p = db.get(it.id);
    return !p || displayPrice(p.price) <= 0 || p.stock_status === "out_of_stock";
  });
  if (missing.length) {
    const names = missing.map((it) => db.get(it.id)?.name || it.name || `#${it.id}`).join(", ");
    return {
      ok: false,
      error: `Produsul ${names} nu mai este disponibil. Scoate-l din coș și încearcă din nou.`,
      missing: missing.map((it) => it.id),
    };
  }

  // Acelasi produs pe doua randuri se uneste (cosul il uneste deja, dar nu ne bazam pe asta).
  const merged = new Map<number, (typeof items)[number]>();
  for (const it of items) {
    const prev = merged.get(it.id);
    if (prev) prev.quantity = normalizeQuantity(prev.quantity + it.quantity);
    else merged.set(it.id, { ...it });
  }

  const lines: ServerCartLine[] = [...merged.values()].map((it) => {
    const p = db.get(it.id)!;
    const unit = displayPrice(p.price);
    return {
      product_id: it.id,
      product_slug: String(p.slug || ""),
      product_name: String(p.name || ""),
      unit_price: unit,
      quantity: it.quantity,
      line_total: unit * it.quantity,
      image_url: it.image,
      page_path: it.pagePath,
    };
  });
  const totals = computeCartTotals(lines.map((l) => ({ price: l.unit_price, quantity: l.quantity })), rules);
  return { ok: true, lines, totals };
}

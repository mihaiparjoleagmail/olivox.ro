// Cosul olivox — mai multe produse Snep intr-o singura comanda.
//
// Fisier PUR (tipuri + calcule), fara React si fara Supabase: il folosesc
// CartProvider si pagina /cos in browser, dar si /api/orders pe server
// (lib/order-pricing.ts), care recalculeaza totalul cu ACEEASI functie
// (computeCartTotals) din preturile citite din baza de date.
//
// Transportul se aplica O SINGURA DATA pe comanda, dupa valoarea TUTUROR
// produselor din cos (plajele din Admin -> Setari, vezi lib/shipping.ts) —
// nu per produs.

import { lineTotal } from "./price";
import { normalizeTiers, resolveShippingCost, type ShippingTier } from "./shipping";

/** Cantitatea maxima pe un rand de cos (aceeasi limita ca pe server). */
export const MAX_QUANTITY = 99;
/** Plafon de siguranta pentru numarul de randuri dintr-o comanda. */
export const MAX_CART_ITEMS = 30;
export const CART_STORAGE_KEY = "olivox_cart_v1";
export const CART_CONTACT_KEY = "olivox_cart_contact_v1";

export interface CartItem {
  productId: number;
  slug: string;
  name: string;
  /** Pretul unitar afisat (intreg, rotunjit in sus — displayPrice). */
  price: number;
  quantity: number;
  image: string;
  /** Calea paginii produsului (/produse/<categorie>/<produs>). */
  pagePath: string;
  addedAt: number;
}

export function normalizeQuantity(raw: unknown): number {
  const q = Math.floor(Number(raw) || 1);
  return Math.min(MAX_QUANTITY, Math.max(1, q));
}

export interface ShippingRules {
  shippingCost?: number;
  shippingTiers?: ShippingTier[];
}

export interface CartTotals {
  /** Valoarea produselor, fara transport. */
  productsTotal: number;
  shipping: number;
  total: number;
  /** Numarul total de bucati. */
  units: number;
  /**
   * Urmatoarea plaja care ieftineste transportul (null daca nu mai exista).
   * `remaining` = cati lei mai trebuie adaugati in cos ca sa se aplice.
   */
  nextTier: { minValue: number; cost: number; remaining: number } | null;
}

/** Totalurile cosului: aceeasi functie in browser si pe server. */
export function computeCartTotals(
  lines: { price: number; quantity: number }[],
  rules: ShippingRules
): CartTotals {
  let productsTotal = 0;
  let units = 0;
  for (const l of lines) {
    const q = normalizeQuantity(l.quantity);
    productsTotal += lineTotal(l.price, q);
    units += q;
  }
  const shipping = productsTotal > 0 ? resolveShippingCost(productsTotal, rules) : 0;
  let nextTier: CartTotals["nextTier"] = null;
  if (productsTotal > 0) {
    for (const t of normalizeTiers(rules.shippingTiers)) {
      if (t.minValue > productsTotal && t.cost < shipping) {
        nextTier = { minValue: t.minValue, cost: t.cost, remaining: t.minValue - productsTotal };
        break;
      }
    }
  }
  return { productsTotal, shipping, total: productsTotal + shipping, units, nextTier };
}

function isItem(v: unknown): v is CartItem {
  const it = v as CartItem;
  return !!it && typeof it === "object" && Number(it.productId) > 0 && typeof it.name === "string";
}

export function loadCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isItem).map((it) => ({ ...it, quantity: normalizeQuantity(it.quantity) })).slice(0, MAX_CART_ITEMS);
  } catch {
    return [];
  }
}

export function saveCart(items: CartItem[]): void {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {}
}

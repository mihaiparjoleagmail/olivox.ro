import { supabaseAdmin as supabase } from "./supabase-admin";
import { lineTotal } from "./price";

/**
 * Valoarea produselor dintr-o comanda, recalculata pe server din baza de date.
 *
 * Formularul de comanda trimite si el `products_value`, dar suma aceea vine din
 * browser (pagina poate fi veche dupa o sincronizare de preturi, sau poate fi
 * modificata de mana). Aici refacem calculul din aceleasi surse ca pagina:
 * pretul produsului din `products`, rotunjit in sus prin `lineTotal` (vezi
 * @/lib/price), inmultit cu cantitatea. Transportul il adauga apoi ruta, din
 * setari, cu `resolveShippingCost`.
 *
 * Intoarce null daca produsul nu se gaseste — atunci ruta ramane la valoarea
 * trimisa de formular, ca sa nu pierdem comanda.
 */
export const MAX_QUANTITY = 99;

export function normalizeQuantity(raw: unknown): number {
  const q = Math.floor(Number(raw) || 1);
  return Math.min(MAX_QUANTITY, Math.max(1, q));
}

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

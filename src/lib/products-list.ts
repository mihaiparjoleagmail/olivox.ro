// Lista de produse (paginata, cu filtre si cautare fara diacritice). Folosita de
// /api/products (vizitator: regulile Supabase ascund produsele indisponibile) si
// de /api/admin/products (admin: vede tot catalogul, inclusiv indisponibilele).
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Text pregatit pentru cautare: fara diacritice, majuscule uniforme, doar
 * litere si cifre. "VINCÌ" si "vinci" ajung amandoua "VINCI".
 */
export function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

type ListResult = { body: Record<string, unknown>; status: number };
const json = (b: Record<string, unknown>, init?: { status: number }): ListResult => ({ body: b, status: init?.status ?? 200 });

export async function listProducts(supabase: SupabaseClient, searchParams: URLSearchParams): Promise<ListResult> {
  const category = searchParams.get("category");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
  const perPage = Math.min(1000, Math.max(1, parseInt(searchParams.get("per_page") || "24") || 24));
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  let query = supabase
    .from("products")
    .select("id, name, slug, r2_image_url, image_url, price, currency, category_slugs, short_description, sku, stock_status, imported_at", { count: "exact" });

  if (category) {
    query = query.contains("category_slugs", [category]);
  }
  // admin: filtru dupa stoc (Disponibile / Indisponibile)
  const stock = searchParams.get("stock");
  if (stock === "in_stock" || stock === "out_of_stock") query = query.eq("stock_status", stock);

  const searchTerm = searchParams.get("search");
  if (searchTerm) {
    /*
     * Cautarea acopera si numele, si codul ("4000342" trebuie sa dea VINCÌ), si
     * trebuie sa ignore diacriticele ("vinci" trebuie sa dea "VINCÌ").
     *
     * `ilike` din Postgres ignora majusculele, dar nu si diacriticele, iar
     * `unaccent` ar cere o extensie si un index adaugate in baza. Catalogul are
     * cateva sute de produse, deci filtram in cod: citim doar id + nume + cod,
     * normalizam ambele parti si cerem apoi randurile potrivite. Sortarea si
     * paginarea raman pe server.
     */
    const words = normalizeSearch(searchTerm).split(" ").filter(Boolean);
    if (words.length === 0) {
      return json({ products: [], total: 0, page, per_page: perPage, total_pages: 0 });
    }

    let indexQuery = supabase.from("products").select("id, name, sku").limit(5000);
    if (category) indexQuery = indexQuery.contains("category_slugs", [category]);
    if (stock === "in_stock" || stock === "out_of_stock") indexQuery = indexQuery.eq("stock_status", stock);
    const { data: index, error: indexError } = await indexQuery;
    if (indexError) {
      return json({ products: [], total: 0 }, { status: 500 });
    }

    const matched = (index || [])
      .filter((p) => {
        const haystack = normalizeSearch(`${p.name || ""} ${p.sku || ""}`);
        return words.every((w) => haystack.includes(w));
      })
      .map((p) => p.id);

    if (matched.length === 0) {
      return json({ products: [], total: 0, page, per_page: perPage, total_pages: 0 });
    }
    query = query.in("id", matched);
  }

  // Sortare din admin: implicit dupa id, dar si dupa data importului, ca sa se
  // vada imediat produsele nou aduse de la furnizor.
  const sortParam = searchParams.get("sort") || "id";
  const sortCol = ["id", "name", "price", "imported_at"].includes(sortParam) ? sortParam : "id";
  const asc = searchParams.get("dir") === "asc";

  const { data, error, count } = await query
    .order(sortCol, { ascending: asc, nullsFirst: false })
    .range(from, to);

  if (error) {
    return json({ products: [], total: 0 }, { status: 500 });
  }

  return json({
    products: data || [],
    total: count || 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count || 0) / perPage),
  });
}

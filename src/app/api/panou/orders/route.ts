import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { sessionDistributor } from "@/lib/distributors-server";

// Comenzile venite prin magazinul distribuitorului logat; el le schimba statusul.
const ORDER_STATUSES = ["in procesare", "finalizata", "livrat", "anulata", "retur"];

export async function GET(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("distributor_id", d.id)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = data || [];

  // Produsele comenzilor: codul Snep (sku), poza si pagina de pe site. Comenzile
  // cu un singur produs (sau fara coloana `items`) au doar product_id/product_name.
  type Item = { product_id?: number | null; product_name: string; product_slug?: string; quantity: number; unit_price?: number; line_total?: number; image_url?: string; page_path?: string };
  const itemsOf = (o: Record<string, any>): Item[] => {
    if (Array.isArray(o.items) && o.items.length) return o.items;
    const qty = Number(o.quantity) || 1;
    const products = Math.max(0, (Number(o.order_value) || 0) - (Number(o.shipping_cost) || 0));
    return [{ product_id: o.product_id, product_name: o.product_name, product_slug: o.product_slug, quantity: qty,
      ...(products ? { unit_price: Math.round((products / qty) * 100) / 100, line_total: products } : {}) }];
  };
  const ids = [...new Set(rows.flatMap((o) => itemsOf(o).map((i) => Number(i.product_id)).filter(Boolean)))];
  const prod = new Map<number, { sku: string; image: string; path: string }>();
  if (ids.length) {
    const { data: ps } = await supabase.from("products").select("id, slug, sku, category_slugs, r2_image_url, image_url").in("id", ids);
    for (const p of ps || []) {
      const cat = Array.isArray(p.category_slugs) ? p.category_slugs[0] : "";
      prod.set(p.id, { sku: p.sku || "", image: p.r2_image_url || p.image_url || "", path: cat && p.slug ? `/produse/${cat}/${p.slug}` : "" });
    }
  }

  // doar ce ii trebuie distribuitorului (fara note interne, facturi, IP etc.)
  return NextResponse.json(rows.map((o) => ({
    id: o.id, created_at: o.created_at, status: o.status,
    customer_name: o.customer_name, customer_phone: o.customer_phone, customer_email: o.customer_email,
    address: o.address, county: o.county, localitate: o.localitate, strada: o.strada, postal_code: o.postal_code, birth_date: o.birth_date, observations: o.observations,
    product_name: o.product_name, quantity: o.quantity,
    items: itemsOf(o).map((i) => {
      const p = prod.get(Number(i.product_id));
      return { product_name: i.product_name, quantity: i.quantity, unit_price: i.unit_price, line_total: i.line_total,
        sku: p?.sku || "", image_url: i.image_url || p?.image || "", page_path: p?.path || i.page_path || "" };
    }),
    order_value: o.order_value, shipping_cost: o.shipping_cost, shipping_method: o.shipping_method,
    order_source: o.order_source,
    distributor_notes: o.distributor_notes || "",
  })));
}

// PATCH {id, status?, notes?}: statusul si/sau observatiile distribuitorului.
// La anulare observatia e obligatorie (de ce s-a anulat).
export async function PATCH(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id) return NextResponse.json({ error: "Comandă lipsă." }, { status: 400 });
  const update: Record<string, string | null> = {};
  if (body?.status !== undefined) {
    const status = String(body.status);
    if (!ORDER_STATUSES.includes(status)) return NextResponse.json({ error: "Status invalid." }, { status: 400 });
    update.status = status;
  }
  if (typeof body?.notes === "string") update.distributor_notes = body.notes.trim().slice(0, 2000) || null;
  // o comanda anulata are mereu motivul scris: la anulare (sau dupa) observatia nu poate ramane goala
  if (update.status === "anulata" || "distributor_notes" in update) {
    const { data: cur } = await supabase.from("orders").select("status, distributor_notes").eq("id", id).eq("distributor_id", d.id).maybeSingle();
    if (!cur) return NextResponse.json({ error: "Comanda nu e din magazinul tău." }, { status: 404 });
    const finalStatus = update.status ?? cur.status;
    const finalNotes = "distributor_notes" in update ? update.distributor_notes : cur.distributor_notes;
    if (finalStatus === "anulata" && !finalNotes) {
      return NextResponse.json({ error: "Scrie la observații de ce se anulează comanda." }, { status: 400 });
    }
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: "Nimic de salvat." }, { status: 400 });
  const { data, error } = await supabase
    .from("orders").update(update).eq("id", id).eq("distributor_id", d.id).select("id, status, distributor_notes").maybeSingle();
  if (error) {
    const missing = /distributor_notes/.test(error.message);
    return NextResponse.json({ error: missing ? "Observațiile nu sunt încă activate pe site (lipsește coloana distributor_notes)." : error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Comanda nu e din magazinul tău." }, { status: 404 });
  return NextResponse.json(data);
}

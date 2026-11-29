import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { cartIdFromToken, type RecoveryState } from "@/lib/cart-recovery";
import { displayPrice } from "@/lib/price";

// GET /api/orders/recuperare?t=<token>: cosul abandonat din linkul de recuperare (email / SMS),
// cu preturile si stocul de acum, plus datele de contact pentru formular. Vezi lib/cart-recovery.ts.

export const dynamic = "force-dynamic";

interface SnapItem { product_id?: number; quantity?: number; page_path?: string }

export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = cartIdFromToken(url.searchParams.get("t"));
  if (!id) return NextResponse.json({ error: "Link invalid" }, { status: 404 });

  const { data: cart } = await supabase
    .from("abandoned_carts")
    .select("id, customer_name, customer_phone, customer_email, address, product_id, snapshot")
    .eq("id", id)
    .maybeSingle();
  if (!cart) return NextResponse.json({ error: "Coșul nu mai există" }, { status: 404 });

  const snap = (cart.snapshot || {}) as Record<string, unknown>;
  // Cosurile vechi (formularul de pe pagina de produs) au un singur produs, pe rand.
  const raw: SnapItem[] = Array.isArray(snap.items) && snap.items.length
    ? (snap.items as SnapItem[])
    : cart.product_id ? [{ product_id: cart.product_id, quantity: Number(snap.quantity) || 1 }] : [];
  const ids = [...new Set(raw.map((it) => Number(it.product_id)).filter((n) => n > 0))];
  const { data: products } = ids.length
    ? await supabase.from("products").select("id, name, slug, price, stock_status, r2_image_url, image_url").in("id", ids)
    : { data: [] as Record<string, unknown>[] };
  const byId = new Map((products || []).map((p) => [Number(p.id), p]));

  const items = raw
    .map((it) => {
      const p = byId.get(Number(it.product_id));
      if (!p || p.stock_status === "out_of_stock" || displayPrice(p.price as number) <= 0) return null;
      return {
        productId: Number(p.id),
        slug: String(p.slug || ""),
        name: String(p.name || ""),
        price: displayPrice(p.price as number),
        quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
        image: String(p.r2_image_url || p.image_url || ""),
        pagePath: typeof it.page_path === "string" ? it.page_path : "",
      };
    })
    .filter(Boolean);

  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const contact = {
    name: str(cart.customer_name),
    phone: str(cart.customer_phone),
    email: str(cart.customer_email),
    birthDate: str(snap.birth_date),
    postalCode: str(snap.postal_code),
    // Coșurile vechi au doar adresa compusă: o punem pe strada, ca să se vadă.
    strada: str(snap.strada) || (snap.judet_name ? "" : str(cart.address)),
    judetId: str(snap.judet_id),
    judetName: str(snap.judet_name),
    localitate: str(snap.localitate),
  };

  // Statistica: clientul a deschis linkul (canalul: c=e email, c=s SMS).
  const state = (snap.recovery || {}) as RecoveryState & { opened_via?: string };
  if (!state.opened_at && url.searchParams.get("admin") !== "1") {
    const via = url.searchParams.get("c");
    await supabase.from("abandoned_carts")
      .update({ snapshot: { ...snap, recovery: { ...state, opened_at: new Date().toISOString(), opened_via: via === "s" ? "sms" : via === "e" ? "email" : "" } } })
      .eq("id", id);
  }

  return NextResponse.json({ items, contact }, { headers: { "Cache-Control": "no-store" } });
}

import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { recoveryToken } from "@/lib/cart-recovery";
import { sessionDistributor, storeUrl } from "@/lib/distributors-server";

// Cosurile abandonate din magazinul distribuitorului logat (snapshot.distributor_slug),
// cu aceleasi actiuni ca in admin: rezolvat / redeschide / sterge.

export async function GET(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!d.slug) return NextResponse.json([]);
  const slug = d.slug;
  const { data, error } = await supabase
    .from("abandoned_carts")
    .select("*")
    .eq("snapshot->>distributor_slug", slug)
    .order("last_seen_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json((data || []).map((r) => {
    // starea interna a recuperarii (emailuri/SMS trimise) nu e treaba distribuitorului
    const snapshot = r.snapshot && typeof r.snapshot === "object" ? { ...r.snapshot } : null;
    if (snapshot) {
      delete snapshot.recovery; delete snapshot.distributor_slug;
      // locatia si sursa raman; IP-ul nu (date personale de care distribuitorul nu are nevoie)
      if (snapshot.visitor && typeof snapshot.visitor === "object") { const { ip: _ip, ...v } = snapshot.visitor as Record<string, unknown>; snapshot.visitor = v; }
    }
    return {
      id: r.id, session_id: r.session_id, created_at: r.created_at, last_seen_at: r.last_seen_at, resolved_at: r.resolved_at,
      customer_name: r.customer_name, customer_phone: r.customer_phone, customer_email: r.customer_email, address: r.address,
      product_id: r.product_id, product_name: r.product_name, product_slug: r.product_slug,
      user_agent: r.user_agent, url: r.url, snapshot,
      // cosul refacut, cu datele precompletate, in magazinul lui; admin=1: nu se salveaza din nou ca abandonat
      admin_link: `${storeUrl(slug)}/cos?recuperare=${recoveryToken(r.id)}&admin=1`,
    };
  }));
}

async function own(id: number, slug: string): Promise<boolean> {
  const { data } = await supabase.from("abandoned_carts").select("id").eq("id", id).eq("snapshot->>distributor_slug", slug).maybeSingle();
  return !!data;
}

export async function PATCH(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id || !d.slug || !(await own(id, d.slug))) return NextResponse.json({ error: "Coșul nu e din magazinul tău." }, { status: 404 });
  const { data, error } = await supabase
    .from("abandoned_carts").update({ resolved_at: body.resolved ? new Date().toISOString() : null }).eq("id", id).select("id, resolved_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function DELETE(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id || !d.slug || !(await own(id, d.slug))) return NextResponse.json({ error: "Coșul nu e din magazinul tău." }, { status: 404 });
  const { error } = await supabase.from("abandoned_carts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

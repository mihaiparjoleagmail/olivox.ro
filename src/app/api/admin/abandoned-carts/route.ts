import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { recoveryToken } from "@/lib/cart-recovery";
import { BASE_URL, storeUrl } from "@/lib/distributors-server";

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const decoded = atob(auth.slice(6));
  const [user, pass] = decoded.split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}

export async function GET(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase
    .from("abandoned_carts")
    .select("*")
    .order("last_seen_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: String(error) }, { status: 500 });
  // „Detalii” din admin: coșul refăcut, cu datele precompletate, pe magazinul unde a fost lăsat.
  // admin=1: fără statistici de recuperare și fără să se salveze din nou ca abandonat (vezi /cos).
  const rows = (data || []).map((r) => {
    const slug = r.snapshot && typeof r.snapshot.distributor_slug === "string" ? r.snapshot.distributor_slug : null;
    return { ...r, admin_link: `${slug ? storeUrl(slug) : BASE_URL}/cos?recuperare=${recoveryToken(r.id)}&admin=1` };
  });
  return NextResponse.json(rows);
}

export async function PATCH(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { id, resolved } = body;
  const update = { resolved_at: resolved ? new Date().toISOString() : null };
  const { data, error } = await supabase
    .from("abandoned_carts")
    .update(update)
    .eq("id", id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: String(error) }, { status: 500 });
  return NextResponse.json(data);
}

export async function DELETE(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { id } = body;
  const { error } = await supabase.from("abandoned_carts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: String(error) }, { status: 500 });
  return NextResponse.json({ ok: true });
}

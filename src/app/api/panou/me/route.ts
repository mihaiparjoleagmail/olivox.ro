import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { sessionDistributor, storeUrl } from "@/lib/distributors-server";

const PROFILE = ["display_name", "whatsapp", "bio", "photo_url"] as const;

// Profilul distribuitorului logat + echipa lui (doar nume si magazin).
export async function GET(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: team } = await supabase
    .from("distributors")
    .select("id, name, display_name, slug, status, approved_at")
    .eq("sponsor_id", d.id)
    .order("created_at", { ascending: false });
  return NextResponse.json({
    id: d.id,
    name: d.name,
    email: d.email,
    phone: d.phone,
    slug: d.slug,
    snep_code: d.snep_code,
    store_url: d.slug ? storeUrl(d.slug) : "",
    display_name: d.display_name || "",
    whatsapp: d.whatsapp || "",
    bio: d.bio || "",
    photo_url: d.photo_url || "",
    has_password: !!d.password_hash,
    team: (team || [])
      .filter((t) => t.status === "approved")
      .map((t) => ({ id: t.id, name: t.display_name || t.name, slug: t.slug, approved_at: t.approved_at })),
    team_pending: (team || []).filter((t) => t.status === "pending").length,
  });
}

export async function PATCH(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const update: Record<string, string | null> = {};
  for (const k of PROFILE) {
    if (typeof body[k] === "string") update[k] = body[k].trim().slice(0, k === "bio" ? 400 : 300) || null;
  }
  if (update.photo_url && !/^https:\/\//.test(update.photo_url)) delete update.photo_url;
  if (update.whatsapp && update.whatsapp.replace(/\D/g, "").length < 9) {
    return NextResponse.json({ error: "Numărul de WhatsApp nu pare corect." }, { status: 400 });
  }
  const { error } = await supabase.from("distributors").update(update).eq("id", d.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { slugProblem, slugify } from "@/lib/distributors";

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const [user, pass] = atob(auth.slice(6)).split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}

const missing = (msg: string) => /does not exist|Could not find the table/i.test(msg);

export async function GET(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase
    .from("distributors")
    .select("id, created_at, name, phone, email, status, slug, snep_code, sponsor_id, notes, approved_at, consent_at, source")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    if (missing(error.message)) return NextResponse.json({ error: "missing_table" }, { status: 503 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}

export async function PATCH(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id) return NextResponse.json({ error: "id lipsa" }, { status: 400 });

  const { data: cur, error: curErr } = await supabase.from("distributors").select("*").eq("id", id).single();
  if (curErr || !cur) return NextResponse.json({ error: "Distribuitorul nu exista." }, { status: 404 });

  const update: Record<string, unknown> = {};
  for (const k of ["name", "phone", "email", "snep_code", "notes"] as const) {
    if (typeof body[k] === "string") update[k] = body[k].trim() || (k === "snep_code" || k === "notes" ? null : cur[k]);
  }

  if ("sponsor_id" in body) {
    const sp = body.sponsor_id === null || body.sponsor_id === "" ? null : Number(body.sponsor_id);
    if (sp === id) return NextResponse.json({ error: "Nu poate fi propriul sponsor." }, { status: 400 });
    // fara bucle: sponsorul ales nu are voie sa fie in echipa acestui distribuitor
    if (sp) {
      const { data: all } = await supabase.from("distributors").select("id, sponsor_id");
      const parent = new Map((all || []).map((r) => [r.id as number, r.sponsor_id as number | null]));
      let p: number | null = sp;
      for (let i = 0; p && i < 100; i++) {
        if (p === id) return NextResponse.json({ error: "Sponsorul ales face parte din echipa acestui distribuitor." }, { status: 400 });
        p = parent.get(p) ?? null;
      }
    }
    update.sponsor_id = sp;
  }

  const wantStatus = body.status as string | undefined;
  const slugIn = typeof body.slug === "string" ? slugify(body.slug) : undefined;
  if (slugIn !== undefined) {
    if (slugIn) {
      const prob = slugProblem(slugIn);
      if (prob) return NextResponse.json({ error: prob }, { status: 400 });
    }
    update.slug = slugIn || null;
  }

  if (wantStatus && ["pending", "approved", "rejected"].includes(wantStatus)) {
    update.status = wantStatus;
    if (wantStatus === "approved") {
      const slug = (update.slug as string | null | undefined) ?? cur.slug;
      if (!slug) return NextResponse.json({ error: "Alege adresa magazinului înainte de aprobare." }, { status: 400 });
      if (!cur.approved_at) update.approved_at = new Date().toISOString();
    }
  }

  const { data, error } = await supabase.from("distributors").update(update).eq("id", id).select().single();
  if (error) {
    if (/duplicate key|unique/i.test(error.message)) {
      return NextResponse.json({ error: "Adresa magazinului e deja folosită de alt distribuitor." }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}

export async function DELETE(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id) return NextResponse.json({ error: "id lipsa" }, { status: 400 });
  const { error } = await supabase.from("distributors").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

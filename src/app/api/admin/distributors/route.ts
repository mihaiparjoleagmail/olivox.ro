import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { slugProblem, slugify } from "@/lib/distributors";
import { sendLoginEmail, sendWelcomeEmail, createLoginToken, BASE_URL } from "@/lib/distributors-server";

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
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    if (missing(error.message)) return NextResponse.json({ error: "missing_table" }, { status: 503 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // fara hash-ul parolei; adminul vede doar daca distribuitorul si-a setat parola
  return NextResponse.json((data || []).map(({ password_hash, ...r }) => ({ ...r, has_password: !!password_hash })));
}

export async function PATCH(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!id) return NextResponse.json({ error: "id lipsa" }, { status: 400 });

  const { data: cur, error: curErr } = await supabase.from("distributors").select("*").eq("id", id).single();
  if (curErr || !cur) return NextResponse.json({ error: "Distribuitorul nu exista." }, { status: 404 });

  // Link de intrare in panou, pentru copiat si trimis pe WhatsApp (o folosire, 7 zile).
  if (body.action === "login_link") {
    if (cur.status !== "approved") return NextResponse.json({ error: "Doar distribuitorii aprobați au panou." }, { status: 400 });
    try {
      const token = await createLoginToken(cur.id, 24 * 7);
      return NextResponse.json({ ok: true, url: `${BASE_URL}/panou?t=${token}` });
    } catch (e) {
      return NextResponse.json({ error: `Linkul nu s-a putut genera: ${e instanceof Error ? e.message : e}` }, { status: 500 });
    }
  }

  // Doar retrimite linkul de intrare in panou.
  if (body.action === "send_login") {
    if (cur.status !== "approved") return NextResponse.json({ error: "Doar distribuitorii aprobați au panou." }, { status: 400 });
    try {
      await sendLoginEmail(cur);
      return NextResponse.json({ ok: true });
    } catch (e) {
      return NextResponse.json({ error: `Emailul nu a plecat: ${e instanceof Error ? e.message : e}` }, { status: 500 });
    }
  }

  const update: Record<string, unknown> = {};
  const REQUIRED = new Set(["name", "phone", "email"]);
  for (const k of ["name", "phone", "email", "snep_code", "notes", "display_name", "whatsapp", "bio", "photo_url"] as const) {
    if (typeof body[k] === "string") update[k] = body[k].trim() || (REQUIRED.has(k) ? cur[k] : null);
  }
  if (typeof update.email === "string") update.email = update.email.toLowerCase();
  // campurile etapei 2 trimise cand coloanele inca nu exista: nu le scriem
  if (!("display_name" in cur)) for (const k of ["display_name", "whatsapp", "bio", "photo_url"]) delete update[k];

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

  // Prima aprobare: emailul de bun venit cu linkul magazinului si intrarea in panou.
  let welcome: string | undefined;
  if (wantStatus === "approved" && !cur.approved_at) {
    try {
      await sendWelcomeEmail({ id: data.id, name: data.display_name || data.name, email: data.email, slug: data.slug });
      welcome = "sent";
    } catch (e) {
      welcome = `Emailul de bun venit nu a plecat: ${e instanceof Error ? e.message : e}`;
    }
  }
  const { password_hash: _ph, ...safe } = data || {};
  return NextResponse.json({ ...safe, welcome });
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

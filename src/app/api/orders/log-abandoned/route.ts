import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { distributorForRequest } from "@/lib/distributors-server";

/**
 * Snapshot-ul nou de la client + ce pune doar serverul: starea recuperarii (emailul / SMS-ul
 * deja trimise nu se mai trimit inca o data) si magazinul distribuitorului.
 */
function mergeSnapshot(incoming: unknown, previous: unknown, distributorSlug: string | null, visitor: Visitor | null): Record<string, unknown> {
  const inc = incoming && typeof incoming === "object" ? { ...(incoming as Record<string, unknown>) } : {};
  const prev = previous && typeof previous === "object" ? (previous as Record<string, unknown>) : {};
  delete inc.recovery;
  delete inc.distributor_slug;
  delete inc.visitor;
  if (visitor) inc.visitor = visitor;
  else if (prev.visitor) inc.visitor = prev.visitor;
  if (prev.recovery) inc.recovery = prev.recovery;
  // cosul inca deschis ramane al magazinului in care a fost lasat (nu trece la alt distribuitor)
  const slug = (typeof prev.distributor_slug === "string" ? prev.distributor_slug : null) || distributorSlug;
  if (slug) inc.distributor_slug = slug;
  return inc;
}

/** IP-ul si locatia vizitatorului, din headerele puse de Vercel (nu de browser). */
type Visitor = { ip: string; city: string; region: string; country: string };
function visitorFrom(request: Request): Visitor | null {
  const h = request.headers;
  const dec = (v: string | null) => { try { return decodeURIComponent(v || ""); } catch { return v || ""; } };
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "";
  const v = { ip, city: dec(h.get("x-vercel-ip-city")), region: dec(h.get("x-vercel-ip-country-region")), country: h.get("x-vercel-ip-country") || "" };
  return v.ip || v.city || v.country ? v : null;
}

function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? digits : null;
}

export async function POST(request: Request) {
  try {
    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
      const text = await request.text().catch(() => "");
      try {
        body = JSON.parse(text);
      } catch {
        body = {};
      }
    }

    const sessionId = typeof body.session_id === "string" ? body.session_id.slice(0, 100) : null;
    if (!sessionId) {
      return NextResponse.json({ ok: false, reason: "missing session_id" }, { status: 200 });
    }

    const customerPhone = typeof body.customer_phone === "string" ? body.customer_phone.slice(0, 50) : null;
    const phoneDigits = normalizePhone(customerPhone);

    const row = {
      session_id: sessionId,
      last_seen_at: new Date().toISOString(),
      customer_name: typeof body.customer_name === "string" ? body.customer_name.slice(0, 200) : null,
      customer_phone: customerPhone,
      normalized_phone: phoneDigits,
      customer_email: typeof body.customer_email === "string" ? body.customer_email.slice(0, 200) : null,
      address: typeof body.address === "string" ? body.address.slice(0, 500) : null,
      product_id: typeof body.product_id === "number" ? body.product_id : null,
      product_name: typeof body.product_name === "string" ? body.product_name.slice(0, 300) : null,
      product_slug: typeof body.product_slug === "string" ? body.product_slug.slice(0, 300) : null,
      brand_name: typeof body.brand_name === "string" ? body.brand_name.slice(0, 100) : null,
      model_name: typeof body.model_name === "string" ? body.model_name.slice(0, 200) : null,
      snapshot: null as Record<string, unknown> | null,
      user_agent: request.headers.get("user-agent")?.slice(0, 500) || null,
      url: typeof body.url === "string" ? body.url.slice(0, 500) : null,
    };

    const distributor = await distributorForRequest(request).catch(() => null);
    const { data: bySession } = await supabase.from("abandoned_carts").select("id, snapshot, resolved_at").eq("session_id", sessionId).limit(1);
    let existing: { id: number; snapshot: unknown; resolved_at: string | null }[] | null = null;
    if (phoneDigits) {
      ({ data: existing } = await supabase
        .from("abandoned_carts")
        .select("id, snapshot, resolved_at")
        .eq("normalized_phone", phoneDigits)
        .order("last_seen_at", { ascending: false })
        .limit(1));
    }
    // Cos inchis (comanda plasata / rezolvat) si client revenit cu alt cos: o luam de la capat.
    const prev = existing?.[0] ?? bySession?.[0];
    row.snapshot = mergeSnapshot(body.snapshot, prev && !prev.resolved_at ? prev.snapshot : null, distributor?.slug ?? null, visitorFrom(request));
    (row as Record<string, unknown>).resolved_at = null;

    if (phoneDigits) {
      if (existing && existing.length > 0) {
        const keepId = existing[0].id;
        const { error: updErr } = await supabase
          .from("abandoned_carts")
          .update(row)
          .eq("id", keepId);
        if (updErr) {
          console.error("log-abandoned merge update error:", updErr);
          return NextResponse.json({ ok: false }, { status: 200 });
        }
        await supabase
          .from("abandoned_carts")
          .delete()
          .eq("normalized_phone", phoneDigits)
          .neq("id", keepId);
        await supabase
          .from("abandoned_carts")
          .delete()
          .eq("session_id", sessionId)
          .neq("id", keepId);
        return NextResponse.json({ ok: true, merged: true, id: keepId }, { status: 200 });
      }
    }

    const { error } = await supabase
      .from("abandoned_carts")
      .upsert(row, { onConflict: "session_id" });

    if (error) {
      console.error("log-abandoned upsert error:", error);
      return NextResponse.json({ ok: false }, { status: 200 });
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    console.error("log-abandoned handler error:", e);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("session_id");
    if (!sessionId) return NextResponse.json({ ok: false }, { status: 200 });
    await supabase.from("abandoned_carts").delete().eq("session_id", sessionId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("log-abandoned delete error:", e);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

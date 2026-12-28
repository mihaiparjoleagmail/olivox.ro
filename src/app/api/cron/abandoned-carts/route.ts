import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { sendAbandonedCartEmail } from "@/lib/email";
import { sendSms, isMobileRo } from "@/lib/sms";
import { recoveryToken, phoneKey, type RecoveryState } from "@/lib/cart-recovery";
import { BASE_URL, getApprovedBySlug, storeUrl } from "@/lib/distributors-server";
import { displayPrice } from "@/lib/price";
import { productInfo, smsRecuperare, type RecoveryProduct } from "@/lib/cart-recovery-content";

// RECUPERARE COSURI ABANDONATE (vercel.json: in fiecare ora).
//
// SMS-ul pleaca doar intre 9 si 21 (ora Romaniei); emailul oricand.
// Cosurile cu email si/sau telefon mobil, lasate de 1 ora pana la 7 zile si nerezolvate,
// primesc O SINGURA DATA un email si un SMS cu linkul /cos?recuperare=<token>, care reface
// cosul si datele de contact. Fara cod de reducere.
// Cosul lasat in magazinul unui distribuitor (ana.olivox.ro) primeste linkul spre acel magazin,
// deci comanda ii ramane distribuitorului; emailul il da pe el ca persoana de contact.
// Nu se trimite nimic daca acelasi client (telefon / email) a plasat intre timp o comanda.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIN_AGE_MS = 60 * 60 * 1000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface Row {
  id: number;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  product_id: number | null;
  product_name: string | null;
  snapshot: Record<string, unknown> | null;
  created_at: string;
  last_seen_at: string;
}

interface SnapItem { product_id?: number; product_name?: string; quantity?: number; page_path?: string }

/** Produsele cosului; cosurile vechi (formularul de pe pagina de produs) au un singur produs, pe rand. */
function cartItems(c: Row): SnapItem[] {
  const items = c.snapshot?.items;
  if (Array.isArray(items) && items.length) return items as SnapItem[];
  return c.product_id ? [{ product_id: c.product_id, product_name: c.product_name || "", quantity: Number(c.snapshot?.quantity) || 1 }] : [];
}

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}` || req.nextUrl.searchParams.get("secret") === secret;
}

/** SMS doar ziua (9-21, ora Romaniei); emailul poate pleca oricand. */
function smsHour(): boolean {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", hour12: false }).format(new Date()));
  return h >= 9 && h < 21;
}

const isEmail = (s: string | null | undefined) => !!s && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const dryRun = req.nextUrl.searchParams.get("dry") === "1";
  const smsOk = smsHour();

  const now = Date.now();
  const { data, error } = await supabase
    .from("abandoned_carts")
    .select("id, customer_name, customer_phone, customer_email, product_id, product_name, snapshot, created_at, last_seen_at")
    .is("resolved_at", null)
    .lte("last_seen_at", new Date(now - MIN_AGE_MS).toISOString())
    .gte("last_seen_at", new Date(now - MAX_AGE_MS).toISOString())
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const pending = ((data || []) as Row[]).filter((c) => {
    const r = (c.snapshot?.recovery || {}) as RecoveryState;
    return (isEmail(c.customer_email) && !r.email_sent_at) || (smsOk && isMobileRo(c.customer_phone) && !r.sms_sent_at);
  });
  if (!pending.length) return NextResponse.json({ ok: true, gasite: 0 });

  // Comenzile recente: clientul care a comandat intre timp nu mai primeste nimic.
  const { data: orders } = await supabase
    .from("orders")
    .select("customer_phone, customer_email, created_at")
    .gte("created_at", new Date(now - MAX_AGE_MS - 86400_000).toISOString())
    .limit(2000);
  const ordered = (c: Row) =>
    (orders || []).some((o) => {
      if (o.created_at < c.created_at) return false;
      const p = phoneKey(c.customer_phone);
      return (p && phoneKey(o.customer_phone) === p) ||
        (isEmail(c.customer_email) && String(o.customer_email || "").trim().toLowerCase() === c.customer_email!.trim().toLowerCase());
    });

  // Preturile si pozele de acum (cosul se reface oricum cu preturile curente).
  const ids = [...new Set(pending.flatMap((c) => cartItems(c).map((it) => Number(it.product_id)).filter((n) => n > 0)))];
  const { data: products } = ids.length
    ? await supabase.from("products").select("id, name, slug, category_slugs, price, stock_status, r2_image_url, image_url, meta_title, meta_description, short_description, description, usage_info, warnings").in("id", ids)
    : { data: [] as Record<string, unknown>[] };
  const byId = new Map((products || []).map((p) => [Number(p.id), p]));

  const report = { gasite: pending.length, emailuri: 0, sms: 0, rezolvateDinComenzi: 0, faraProduse: 0, esuate: [] as string[] };

  for (const c of pending) {
    if (ordered(c)) {
      report.rezolvateDinComenzi++;
      if (!dryRun) await supabase.from("abandoned_carts").update({ resolved_at: new Date().toISOString() }).eq("id", c.id);
      continue;
    }
    const slug = typeof c.snapshot?.distributor_slug === "string" ? c.snapshot.distributor_slug : null;
    const distributor = slug ? await getApprovedBySlug(slug) : null;
    const base = distributor ? storeUrl(distributor.slug) : BASE_URL;

    const items = cartItems(c)
      .map((it) => {
        const p = byId.get(Number(it.product_id));
        if (!p || p.stock_status === "out_of_stock" || displayPrice(p.price as number) <= 0) return null;
        const unit = displayPrice(p.price as number);
        const q = Math.max(1, Math.floor(Number(it.quantity) || 1));
        // page_path vine din browser: il folosim doar daca e chiar o pagina de produs de-a noastra.
        const cat = Array.isArray(p.category_slugs) ? p.category_slugs[0] : null;
        const path = cat ? `/produse/${cat}/${p.slug}` : /^\/produse\/[a-z0-9-]+\/[a-z0-9-]+$/i.test(it.page_path || "") ? it.page_path : null;
        return {
          product_name: String(p.name || it.product_name || ""),
          quantity: q,
          unit_price: unit,
          line_total: unit * q,
          image_url: String(p.r2_image_url || p.image_url || "") || undefined,
          product_url: path ? `${base}${path}` : undefined,
          info: productInfo(p as unknown as RecoveryProduct),
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (!items.length) { report.faraProduse++; continue; }

    const link = `${base}/cos?recuperare=${recoveryToken(c.id)}`;
    const state: RecoveryState = { ...((c.snapshot?.recovery || {}) as RecoveryState) };

    if (dryRun) {
      report.esuate.push(`#${c.id} → ${link} (email: ${isEmail(c.customer_email) && !state.email_sent_at}, sms: ${smsOk && isMobileRo(c.customer_phone) && !state.sms_sent_at})`);
      continue;
    }

    if (isEmail(c.customer_email) && !state.email_sent_at) {
      try {
        await sendAbandonedCartEmail({
          customer_name: c.customer_name || "",
          customer_email: c.customer_email!.trim(),
          items,
          products_value: items.reduce((s, it) => s + it.line_total, 0),
          resume_url: `${link}&c=e`,
          distributor: distributor ? { name: distributor.name, phone: distributor.whatsapp || distributor.phone } : undefined,
        });
        state.email_sent_at = new Date().toISOString();
        report.emailuri++;
      } catch (e) {
        report.esuate.push(`#${c.id} email: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (smsOk && isMobileRo(c.customer_phone) && !state.sms_sent_at) {
      const r = await sendSms(c.customer_phone!, smsRecuperare({ labels: items.map((it) => it.info.label), link: `${link}&c=s`, distributor: distributor?.name }));
      if (r.ok) { state.sms_sent_at = new Date().toISOString(); report.sms++; }
      else report.esuate.push(`#${c.id} sms: ${r.error}`);
    }

    // Recitim snapshot-ul: clientul poate fi revenit pe site intre timp (log-abandoned l-a rescris).
    const { data: fresh } = await supabase.from("abandoned_carts").select("snapshot").eq("id", c.id).maybeSingle();
    const snap = { ...((fresh?.snapshot as Record<string, unknown>) || c.snapshot || {}), recovery: state };
    await supabase.from("abandoned_carts").update({ snapshot: snap }).eq("id", c.id);
  }

  return NextResponse.json({ ok: true, dryRun, ...report });
}

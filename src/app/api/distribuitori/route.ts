import { NextResponse } from "next/server";
import { Resend } from "resend";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { getSiteConfig } from "@/lib/site-config";
import { isEmail, isPhone } from "@/lib/distributors";
import { distributorForRequest } from "@/lib/distributors-server";

// Inscriere „Devino distribuitor”: salveaza cererea (status pending) si
// anunta proprietarul pe email. Daca tabelul nu exista inca (SQL nerulat),
// cererea tot ajunge pe email — nu pierdem niciun doritor.

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const lastHit = new Map<string, number>();

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const body = await request.json().catch(() => ({}));
    // honeypot: robotii completeaza campul ascuns
    if (typeof body?.website === "string" && body.website.trim()) return NextResponse.json({ ok: true });

    const name = String(body?.name || "").trim().slice(0, 120);
    const phone = String(body?.phone || "").trim().slice(0, 40);
    const email = String(body?.email || "").trim().toLowerCase().slice(0, 160);
    const source = String(body?.source || "").slice(0, 120) || null;

    if (name.length < 3) return NextResponse.json({ error: "Scrie numele complet." }, { status: 400 });
    if (!isPhone(phone)) return NextResponse.json({ error: "Numărul de telefon nu pare corect." }, { status: 400 });
    if (!isEmail(email)) return NextResponse.json({ error: "Adresa de email nu pare corectă." }, { status: 400 });
    if (body?.consent !== true) {
      return NextResponse.json({ error: "Bifează acordul pentru prelucrarea datelor, ca să te putem contacta." }, { status: 400 });
    }

    // limita doar pentru cererile valide: o greseala de tastare nu blocheaza clientul
    const now = Date.now();
    if (now - (lastHit.get(ip) || 0) < 20_000) {
      return NextResponse.json({ error: "Ai trimis deja o cerere. Încearcă din nou peste câteva secunde." }, { status: 429 });
    }
    lastHit.set(ip, now);

    let id: number | null = null;
    let duplicate = false;
    // doua interogari .eq (nu .or cu text de la client, care ar putea strica filtrul)
    let { data: existing, error: selErr } = await supabase
      .from("distributors").select("id, status").eq("email", email).limit(1);
    if (!selErr && !(existing && existing.length)) {
      ({ data: existing, error: selErr } = await supabase
        .from("distributors").select("id, status").eq("phone", phone).limit(1));
    }
    const tableMissing = !!selErr && /does not exist|Could not find the table/i.test(selErr.message);
    if (selErr && !tableMissing) console.error("distributors select:", selErr.message);

    if (existing && existing.length) {
      duplicate = true;
      id = existing[0].id;
    } else if (!tableMissing) {
      // Inscris din magazinul / linkul unui distribuitor -> propus sub el (adminul poate schimba).
      const sponsor = await distributorForRequest(request).catch(() => null);
      const { data, error } = await supabase
        .from("distributors")
        .insert({
          name, phone, email, status: "pending",
          consent_at: new Date().toISOString(),
          sponsor_id: sponsor?.id ?? null,
          source, ip, user_agent: request.headers.get("user-agent")?.slice(0, 300) || null,
        })
        .select("id")
        .single();
      if (error) console.error("distributors insert:", error.message);
      else id = data.id;
    }

    if (process.env.RESEND_API_KEY) {
      try {
        const config = await getSiteConfig();
        const resend = new Resend(process.env.RESEND_API_KEY);
        const adminUrl = id ? `https://olivox.ro/admin?tab=distribuitori&d=${id}` : "https://olivox.ro/admin";
        await resend.emails.send({
          from: config.emailFrom || "Olivox <no-reply@olivox.ro>",
          to: config.emailAdmin || "atelieruldeprint@gmail.com",
          replyTo: email,
          subject: `${duplicate ? "Cerere repetată" : "Distribuitor nou"} — ${name}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1e2820">
  <h2 style="color:#2f4a36;margin:0 0 12px">⭐ ${duplicate ? "Cerere repetată de înscriere" : "Cerere nouă: Devino distribuitor"}</h2>
  <table style="border-collapse:collapse;width:100%">
    <tr><td style="padding:6px 0;color:#6d7669;width:110px">Nume</td><td><strong>${esc(name)}</strong></td></tr>
    <tr><td style="padding:6px 0;color:#6d7669">Telefon</td><td><a href="tel:${esc(phone)}">${esc(phone)}</a></td></tr>
    <tr><td style="padding:6px 0;color:#6d7669">Email</td><td><a href="mailto:${esc(email)}">${esc(email)}</a></td></tr>
    ${source ? `<tr><td style="padding:6px 0;color:#6d7669">Sursa</td><td>${esc(source)}</td></tr>` : ""}
  </table>
  ${tableMissing ? `<p style="color:#a94442">Tabelul distributors nu există încă — rulează scripts/sql/distributors.sql în Supabase. Cererea nu a fost salvată în admin, doar în acest email.</p>` : ""}
  <p style="margin-top:20px"><a href="${adminUrl}" style="display:inline-block;padding:10px 20px;background:#2f4a36;color:#fff;text-decoration:none;border-radius:6px">Deschide în admin</a></p>
</div>`,
        });
      } catch (e) {
        console.error("distributor email failed:", e);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("distribuitori route failed:", e);
    return NextResponse.json({ error: "Eroare la trimitere. Încearcă din nou sau sună-ne." }, { status: 500 });
  }
}

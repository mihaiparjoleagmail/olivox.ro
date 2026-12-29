import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { getSiteConfig } from "@/lib/site-config";

// EMAILURI PRIMITE pe @olivox.ro cat timp MX-ul domeniului duce la Resend: atelierul primeste doar
// o instiintare cu text fix; mesajul se citeste in Resend (Emails -> Receiving).
//
// NU retrimitem continutul, expeditorul sau subiectul: pe 29 dec 2026 un phishing primit aici a fost
// retrimis de pe no-reply@olivox.ro si Resend a suspendat contul. Emailurile complete se
// redirectioneaza prin ImprovMX (MX), nu prin Resend.
//
// Variabile: RESEND_API_KEY si RESEND_WEBHOOK_SECRET.

export const dynamic = "force-dynamic";

const adresa = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim().toLowerCase();

export async function POST(req: NextRequest) {
  const key = process.env.RESEND_API_KEY?.trim();
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!key || !webhookSecret) return NextResponse.json({ error: "Redirectionarea nu e configurata" }, { status: 503 });

  const resend = new Resend(key);
  const payload = await req.text();
  let event;
  try {
    event = resend.webhooks.verify({
      payload,
      headers: {
        id: req.headers.get("svix-id") || "",
        timestamp: req.headers.get("svix-timestamp") || "",
        signature: req.headers.get("svix-signature") || "",
      },
      webhookSecret,
    });
  } catch {
    return NextResponse.json({ error: "Semnatura invalida" }, { status: 401 });
  }
  if (event.type !== "email.received") return NextResponse.json({ ok: true, ignorat: event.type });

  const emailId = event.data.email_id;
  const esec = (pas: string, detalii: unknown) => {
    console.error(`[inbound] ${emailId} ${pas}:`, detalii);
    return NextResponse.json({ error: pas }, { status: 500 });
  };

  const config = await getSiteConfig();
  const catre = config.emailAdmin;
  if (!catre) return esec("emailAdmin lipseste din setari", "");

  // Bucla: propriile noastre emailuri nu produc instiintari.
  if (adresa(event.data.from) === adresa(config.emailFrom)) return NextResponse.json({ ok: true, ignorat: "propriu" });

  const { error } = await resend.emails.send(
    {
      from: config.emailFrom,
      to: catre,
      subject: "Mesaj nou primit pe olivox.ro",
      text: "Ai primit un mesaj pe o adresă @olivox.ro. Îl citești în contul Resend olivox: Emails, apoi Receiving.",
    },
    { idempotencyKey: `inbound/${emailId}` }
  );
  if (error) return esec("trimitere", error);
  return NextResponse.json({ ok: true });
}

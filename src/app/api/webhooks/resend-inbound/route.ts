import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import PostalMime from "postal-mime";
import { getSiteConfig } from "@/lib/site-config";

// REDIRECTIONAREA @olivox.ro: orice email primit pe domeniu (comenzi@, contact@ ...) ajunge la
// emailAdmin din Setari. MX-ul domeniului duce la Resend, care anunta aici fiecare email primit
// (webhook „email.received”, doar metadate); continutul il citim noi si il trimitem mai departe.
//
// Nu folosim resend.emails.receiving.forward(): pierde expeditorul, iar raspunsul din Gmail ar
// merge la no-reply. Aici reply-to = clientul.
//
// Variabile: RESEND_INBOUND_KEY (cheie „Full access”; cea de trimitere nu poate citi emailuri)
// si RESEND_WEBHOOK_SECRET. La 5xx Resend reincearca; cheia de idempotenta opreste dublurile.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const adresa = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim().toLowerCase();

export async function POST(req: NextRequest) {
  const key = process.env.RESEND_INBOUND_KEY?.trim();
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

  const { data: email, error } = await resend.emails.receiving.get(emailId);
  if (error || !email) return esec("citire", error);
  // Bucla: propriile noastre emailuri nu se trimit mai departe.
  if (adresa(email.from) === adresa(config.emailFrom)) return NextResponse.json({ ok: true, ignorat: "propriu" });
  if (!email.raw?.download_url) return esec("continut indisponibil", "");

  const raw = await fetch(email.raw.download_url);
  if (!raw.ok) return esec("descarcare", raw.status);
  const mail = await PostalMime.parse(await raw.arrayBuffer(), { attachmentEncoding: "base64" });

  const deLa = mail.from?.address || adresa(email.from);
  const nume = (mail.from?.name || deLa).replace(/["<>\\\r\n]/g, "").trim().slice(0, 80);
  const replyTo = (mail.replyTo || []).map((a) => a.address).filter((a): a is string => !!a);
  const { error: errTrimitere } = await resend.emails.send(
    {
      from: `"${nume} (prin olivox.ro)" <${adresa(config.emailFrom)}>`,
      to: catre,
      replyTo: replyTo.length ? replyTo : deLa,
      subject: mail.subject || "(fără subiect)",
      html: mail.html || undefined,
      text: mail.text || (mail.html ? undefined : "(mesaj fără text)"),
      headers: { "X-Olivox-Catre": email.to.join(", ").slice(0, 300) },
      attachments: mail.attachments.map((a) => ({
        filename: a.filename || "atasament",
        content: String(a.content),
        contentType: a.mimeType,
        contentId: a.contentId?.replace(/^<|>$/g, "") || undefined,
      })),
    } as Parameters<typeof resend.emails.send>[0],
    { idempotencyKey: `inbound/${emailId}` }
  );
  if (errTrimitere) return esec("trimitere", errTrimitere);
  return NextResponse.json({ ok: true });
}

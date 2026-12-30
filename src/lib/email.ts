import { Resend } from "resend";
import { getSiteConfig } from "./site-config";
import { prenumeSigur, type ProductInfo } from "./cart-recovery-content";

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const resend = new Resend(RESEND_API_KEY);

/** Un produs dintr-o comanda din cos, cu pretul recalculat pe server. */
export interface OrderEmailItem {
  product_id: number;
  product_name: string;
  product_slug: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  image_url?: string;
  page_path?: string;
}

function esc(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Randurile cu produse: lista din cos, altfel produsul unic + cantitatea. */
function produseRows(data: OrderEmailData): string {
  if (data.items && data.items.length > 0) {
    const randuri = data.items
      .map(
        (it) =>
          `<tr><td style="font-weight:400;color:#1a1a2e">${esc(it.product_name)}</td><td style="text-align:right;white-space:nowrap">${it.quantity} × ${it.unit_price} = <strong>${it.line_total} RON</strong></td></tr>`
      )
      .join("");
    return `<tr><td colspan="2" style="font-weight:700;color:#374151;padding-top:4px">Produse (${data.items.length})</td></tr>${randuri}${
      data.products_value ? `<tr><td>Total produse</td><td>${data.products_value} RON</td></tr>` : ""
    }`;
  }
  return `<tr><td>Produs</td><td>${esc(data.product_name || "—")}</td></tr>
        <tr><td>Cantitate</td><td>${data.quantity || 1}</td></tr>`;
}

interface OrderEmailData {
  /** Produsele din cos; lipseste la comenzile de un singur produs. */
  items?: OrderEmailItem[];
  /** Valoarea produselor, fara transport. */
  products_value?: number;
  product_name?: string;
  quantity?: number;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  address: string;
  /** dd.mm.yyyy */
  birth_date?: string;
  postal_code?: string;
  observations?: string;
  /** Total de plata: produse + transport. */
  order_value?: number;
  shipping_cost?: number;
  order_id: number;
  /** Comanda venita prin magazinul unui distribuitor: el confirma si trimite linkul de plata. */
  distributor?: { name: string; slug: string; phone: string };
}

/** „Răspunde” din atelier merge la client. O adresă scrisă greșit e lăsată deoparte: Resend ar respinge tot emailul. */
function replyToClient(email?: string | null): string | undefined {
  const adresa = (email || "").trim();
  return /^[A-Za-z0-9_%+'-]+(\.[A-Za-z0-9_%+'-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(adresa) ? adresa : undefined;
}

export async function sendOrderEmail(data: OrderEmailData) {
  if (!RESEND_API_KEY) return;
  const config = await getSiteConfig();
  const adminEmail = config.emailAdmin || "atelieruldeprint@gmail.com";

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f4f5f7; margin: 0; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,0.08); }
    .header { background: #1a6b3a; color: #fff; padding: 24px 32px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .badge { display: inline-block; background: #fff; color: #1a6b3a; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 700; margin-top: 8px; }
    .body { padding: 32px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    td { padding: 9px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; vertical-align: top; }
    td:first-child { width: 140px; font-weight: 600; color: #374151; }
    td:last-child { color: #1a1a2e; }
    .footer { background: #f9fafb; padding: 16px 32px; text-align: center; font-size: 12px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="container">
    <!-- Email catre atelier: fara logo; header navy pal; numarul comenzii = link direct in admin -->
    <div class="header" style="background:#3b4a6b;color:#ffffff;padding:24px 32px;">
      <a href="${String(config.domain || "").replace(/\/+$/, "")}/admin?order=${encodeURIComponent(String(data.order_id))}" title="Deschide comanda în admin" style="color:#d6e4ff;text-decoration:underline;font-size:20px;font-weight:700;font-family:'Segoe UI',Arial,sans-serif;">Comanda #${data.order_id}</a>
    </div>
    <div class="body">
      ${data.distributor ? `<p style="margin:0 0 16px;padding:10px 14px;background:#fdf6e9;border:1px solid #e9d3a8;border-radius:8px;font-size:14px">★ Prin magazinul distribuitorului <strong>${esc(data.distributor.name)}</strong> (${esc(data.distributor.slug)}.olivox.ro) — confirmarea și linkul de plată le face distribuitorul.</p>` : ""}
      <table>
        ${produseRows(data)}
        <tr><td>${config.shippingLabel}</td><td>${data.shipping_cost ? `${data.shipping_cost} RON` : "Gratuit"}</td></tr>
        ${data.order_value ? `<tr><td>Valoare</td><td>${data.order_value} RON${data.shipping_cost ? " (transport inclus)" : ""}</td></tr>` : ""}
        <tr><td>Nume</td><td>${data.customer_name}</td></tr>
        <tr><td>Telefon</td><td>${data.customer_phone}</td></tr>
        ${data.customer_email ? `<tr><td>Email</td><td>${data.customer_email}</td></tr>` : ""}
        ${data.birth_date ? `<tr><td>Data nasterii</td><td>${data.birth_date}</td></tr>` : ""}
        <tr><td>Adresa</td><td>${data.address}</td></tr>
        ${data.postal_code ? `<tr><td>Cod postal</td><td>${data.postal_code}</td></tr>` : ""}
        ${data.observations ? `<tr><td>Observatii</td><td>${data.observations}</td></tr>` : ""}
      </table>
    </div>
    <div class="footer">${config.siteName} &mdash; Comanda primita automat</div>
  </div>
</body>
</html>`;

  const { error } = await resend.emails.send({
    from: config.emailFrom || "Olivox <no-reply@olivox.ro>",
    to: adminEmail,
    replyTo: replyToClient(data.customer_email),
    subject: `${data.distributor ? `[${data.distributor.name}] ` : ""}Comanda #${data.order_id} — ${data.product_name || "produs Snep"}`,
    html,
  });

  if (error) throw error;
}

export async function sendClientEmail(data: OrderEmailData) {
  if (!data.customer_email) return;
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY nu este configurat");
  }
  const config = await getSiteConfig();
  // In magazinul unui distribuitor, clientul vorbeste cu distribuitorul.
  const contactPhone = data.distributor?.phone || config.phone;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f4f5f7; margin: 0; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,0.08); }
    .header { background: #1a6b3a; color: #fff; padding: 24px 32px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .body { padding: 32px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    td { padding: 9px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; vertical-align: top; }
    td:first-child { width: 140px; font-weight: 600; color: #374151; }
    td:last-child { color: #1a1a2e; }
    .footer { background: #f9fafb; padding: 20px 32px; text-align: center; font-size: 12px; color: #9ca3af; }
    .footer a { color: #1a6b3a; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${config.logoHtml}</h1>
    </div>
    <div class="body">
      <p style="font-size:16px;margin-bottom:16px">Salut <strong>${data.customer_name}</strong>,</p>
      <p style="font-size:14px;color:#374151;margin-bottom:20px">Multumim pentru comanda! Am primit-o si o vom procesa in cel mai scurt timp posibil.</p>
      <table>
        <tr><td>Comanda</td><td>#${data.order_id}</td></tr>
        ${produseRows(data)}
        <tr><td>${config.shippingLabel}</td><td>${data.shipping_cost ? `${data.shipping_cost} RON` : "Gratuit"}</td></tr>
        ${data.order_value ? `<tr><td>Total de plata</td><td><strong>${data.order_value} RON</strong></td></tr>` : ""}
        <tr><td>Livrare la</td><td>${data.address}${data.postal_code ? `, cod postal ${data.postal_code}` : ""}</td></tr>
      </table>
      <div style="border:1px solid #e5e7eb;border-left:4px solid #1a6b3a;border-radius:8px;padding:16px 18px;margin-bottom:20px;background:#f9fafb">
        <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#1a6b3a">Plata se efectueaza online, direct catre Snep</p>
        <p style="margin:0 0 10px;font-size:13px;color:#374151;line-height:1.5">
          Dupa verificarea comenzii primesti pe WhatsApp sau pe e-mail linkul securizat de plata cu cardul${data.order_value ? `, pentru suma de <strong>${data.order_value} RON</strong> (produse + transport)` : ""}.
          Olivox nu incaseaza contravaloarea produselor si nu se plateste nimic la curier.
        </p>
      </div>
      <p style="font-size:14px;color:#374151">
        Te vom contacta in scurt timp pentru confirmare (produse, adresa si costul total, inclusiv transportul). Poti sa ne scrii si pe
        <a href="https://wa.me/${contactPhone.replace(/\D/g, "").replace(/^0/, "40")}" style="color:#25D366;font-weight:700">WhatsApp</a>
        sau sa suni la <a href="tel:${contactPhone}" style="color:#1a6b3a;font-weight:600">${contactPhone}</a>${data.distributor ? ` (${esc(data.distributor.name)}, distribuitorul tau Snep)` : ""}.
      </p>
    </div>
    <div class="footer">
      <p>${config.siteName} &mdash; ${config.tagline}</p>
      <p><a href="${config.domain}">${config.domain}</a></p>
    </div>
  </div>
</body>
</html>`;

  const { error } = await resend.emails.send({
    from: config.emailFrom,
    // expeditorul e no-reply: raspunsurile merg la comenzi@, care ajunge la emailAdmin (webhook resend-inbound)
    replyTo: config.emailOrders || config.emailAdmin || undefined,
    to: data.customer_email,
    subject: `Comanda #${data.order_id} confirmata — ${config.siteName}`,
    html,
  });

  if (error) throw error;
}

export interface AbandonedCartEmailItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  image_url?: string;
  /** Pagina produsului, adresa completa. */
  product_url?: string;
  /** Prezentarea scurta, modul de folosire, supliment sau nu (lib/cart-recovery-content). */
  info: ProductInfo;
}

interface AbandonedCartEmailData {
  customer_name: string;
  customer_email: string;
  items: AbandonedCartEmailItem[];
  products_value: number;
  resume_url: string;
  /** Cosul a fost lasat in magazinul unui distribuitor: el e persoana de contact. */
  distributor?: { name: string; phone: string };
}

/** Cate produse primesc prezentare; restul apar doar cu poza si pret. */
const MAX_PREZENTATE = 3;

/** Subiectul si HTML-ul emailului de recuperare: produsele, ce sunt, cum se comanda. Fara reducere. */
export function buildAbandonedCartEmail(
  data: AbandonedCartEmailData,
  config: { logoHtml: string; siteName: string; tagline: string; phone: string; domain: string }
): { subject: string; html: string } {
  const contactPhone = data.distributor?.phone || config.phone;
  const wa = contactPhone.replace(/\D/g, "").replace(/^0/, "40");
  const cine = data.distributor?.name || "Mirela";
  const prenume = prenumeSigur(data.customer_name);
  const prim = data.items[0].info.label;
  const unul = data.items.length === 1;
  const cos = unul ? prim : `${prim} și încă ${data.items.length - 1}`;
  const buton = `<p style="text-align:center;margin:0 0 24px">
        <a href="${esc(data.resume_url)}" style="display:inline-block;background:#1a6b3a;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:15px 30px;border-radius:10px">Înapoi la coșul meu</a>
      </p>`;

  const produse = data.items
    .map((it, i) => {
      const detalii = i < MAX_PREZENTATE;
      const rand = (titlu: string, text: string) =>
        `<p style="margin:8px 0 0;font-size:14px;line-height:1.55;color:#374151">${titlu ? `<strong style="color:#1a1a2e">${titlu}</strong> ` : ""}${esc(text)}</p>`;
      return `<table role="presentation" style="width:100%;border-collapse:collapse;border-bottom:1px solid #e5e7eb"><tr>
        <td style="width:104px;padding:16px 16px 8px 0;vertical-align:top">${
          it.image_url ? `<img src="${esc(it.image_url)}" alt="${esc(it.info.label)}" width="104" height="104" style="display:block;width:104px;height:104px;object-fit:contain;border-radius:8px;background:#f9fafb">` : ""
        }</td>
        <td style="padding:16px 0 8px;vertical-align:middle">
          <p style="margin:0;font-size:16px;font-weight:700;color:#1a1a2e;line-height:1.35">${esc(it.info.label)}</p>
          <p style="margin:4px 0 0;font-size:14px;color:#4b5563">${it.quantity} × ${it.unit_price} RON${it.quantity > 1 ? ` = <strong>${it.line_total} RON</strong>` : ""}${it.info.supplement ? "<br>Supliment alimentar" : ""}</p>
        </td></tr>${
          detalii && (it.info.about || it.info.usage || it.product_url)
            ? `<tr><td colspan="2" style="padding:0 0 18px">
          ${it.info.about ? rand("", it.info.about) : ""}
          ${it.info.usage ? rand("Cum se folosește:", it.info.usage) : ""}
          ${it.product_url ? `<p style="margin:8px 0 0;font-size:14px"><a href="${esc(it.product_url)}" style="color:#1a6b3a;font-weight:600">Ingrediente și detalii complete</a></p>` : ""}
        </td></tr>`
            : ""
        }</table>`;
    })
    .join("");

  const html = `
<!DOCTYPE html>
<html lang="ro">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f5f7;margin:0;padding:16px">
  <div style="display:none;max-height:0;overflow:hidden">Coșul și datele tale sunt salvate. Nu plătești nimic când trimiți comanda.</div>
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
    <div style="background:#1a6b3a;color:#ffffff;padding:20px 24px"><div style="margin:0;font-size:20px;font-weight:700">${config.logoHtml}</div></div>
    <div style="padding:28px 24px">
      <p style="font-size:16px;margin:0 0 12px;color:#1a1a2e">Bună${prenume ? `, ${esc(prenume)}` : ""}!</p>
      <p style="font-size:15px;color:#374151;margin:0 0 20px;line-height:1.55">Sunt ${esc(cine)}${data.distributor ? ", distribuitorul tău Snep" : " de la Olivox"}. Ai început o comandă și nu ai mai trimis-o, așa că ți-am păstrat coșul. Mai jos ai pe scurt ce ai ales.</p>
      ${buton}
      ${produse}
      <p style="font-size:15px;text-align:right;margin:14px 0 24px;color:#374151">Total produse: <strong>${data.products_value} RON</strong><br><span style="font-size:13px;color:#6b7280">Transportul îl vezi în coș.</span></p>
      ${buton}
      <p style="font-size:15px;font-weight:700;color:#1a1a2e;margin:0 0 8px">Ce se întâmplă după ce trimiți comanda</p>
      <ol style="margin:0 0 24px;padding-left:20px;font-size:14px;line-height:1.6;color:#374151">
        <li>Verific comanda și te contactez ca să o confirmăm împreună.</li>
        <li>Primești pe WhatsApp sau pe e-mail linkul securizat de plată cu cardul, direct către Snep.</li>
        <li>După plată, produsele pleacă spre tine. La curier nu plătești nimic.</li>
      </ol>
      <p style="font-size:14px;color:#374151;line-height:1.6;margin:0">
        Nu ești sigur că ți se potrivește? Întreabă-mă înainte să comanzi, pe <a href="https://wa.me/${wa}" style="color:#1a6b3a;font-weight:700">WhatsApp</a>
        sau la <a href="tel:${esc(contactPhone)}" style="color:#1a6b3a;font-weight:700">${esc(contactPhone)}</a>. Condițiile de livrare și retur sunt <a href="${esc(config.domain.replace(/\/+$/, ""))}/livrare-si-retur" style="color:#1a6b3a">aici</a>.
      </p>
    </div>
    <div style="background:#f9fafb;padding:18px 24px;font-size:12px;line-height:1.5;color:#6b7280">
      ${
        data.items.some((it) => it.info.supplement)
          ? `<p style="margin:0 0 10px">Suplimentele alimentare nu sunt medicamente și nu sunt destinate tratării, prevenirii sau vindecării vreunei boli. Nu înlocuiesc o dietă variată și echilibrată. Consultă medicul înainte de utilizare, în special dacă urmezi un tratament medicamentos.</p>`
          : ""
      }
      <p style="margin:0">${config.siteName} &mdash; ${config.tagline}. Primești acest mesaj o singură dată, pentru că ai început o comandă pe site.</p>
    </div>
  </div>
</body>
</html>`;

  return { subject: `${prenume ? `${prenume}, ți-am` : "Ți-am"} păstrat coșul: ${cos}`, html };
}

export async function sendAbandonedCartEmail(data: AbandonedCartEmailData) {
  if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY nu este configurat");
  const config = await getSiteConfig();
  const { subject, html } = buildAbandonedCartEmail(data, config);
  const { error } = await resend.emails.send({ from: config.emailFrom, replyTo: config.emailOrders || config.emailAdmin || undefined, to: data.customer_email, subject, html });
  if (error) throw error;
}

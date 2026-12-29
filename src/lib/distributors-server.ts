// Partea de server a retelei de distribuitori: magazinul dupa subdomeniu /
// cookie, sesiunile panoului (link pe email), emailurile catre distribuitor.
// NU se importa din componente de client.

import { createHash, randomBytes, scrypt as scryptCb, scryptSync, timingSafeEqual } from "crypto";
import { promisify } from "util";
const scryptAsync = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
import { Resend } from "resend";
import { supabaseAdmin as supabase } from "./supabase-admin";
import { getSiteConfig } from "./site-config";
import { REF_COOKIE, SESSION_COOKIE, slugFromHost, MYSNEP_REGISTER_URL, GUIDE_PATH, type Distributor } from "./distributors";

export const BASE_URL = "https://olivox.ro";
export const storeUrl = (slug: string) => `https://${slug}.olivox.ro`;

export interface StoreDistributor {
  id: number;
  slug: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
  bio: string;
  photo_url: string;
}

const PUBLIC_COLS = "id, slug, name, display_name, email, phone, whatsapp, bio, photo_url, status";

function toStore(d: Record<string, unknown>): StoreDistributor {
  return {
    id: d.id as number,
    slug: d.slug as string,
    name: String(d.display_name || d.name || ""),
    email: String(d.email || ""),
    phone: String(d.phone || ""),
    whatsapp: String(d.whatsapp || d.phone || ""),
    bio: String(d.bio || ""),
    photo_url: String(d.photo_url || ""),
  };
}

/** Distribuitorul aprobat cu adresa data, sau null. Tolerant daca lipsesc coloanele etapei 2. */
export async function getApprovedBySlug(slug: string | null | undefined): Promise<StoreDistributor | null> {
  if (!slug || !/^[a-z0-9-]{3,30}$/.test(slug)) return null;
  let { data, error } = await supabase.from("distributors").select(PUBLIC_COLS).eq("slug", slug).eq("status", "approved").maybeSingle();
  if (error && /column/i.test(error.message)) {
    ({ data, error } = await supabase.from("distributors").select("id, slug, name, email, phone, status").eq("slug", slug).eq("status", "approved").maybeSingle());
  }
  if (error || !data) return null;
  return toStore(data as Record<string, unknown>);
}

function readCookie(request: Request, name: string): string {
  const raw = request.headers.get("cookie") || "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}

/** Distribuitorul caruia ii apartine cererea: subdomeniul are prioritate, apoi cookie-ul de 30 de zile. */
export async function distributorForRequest(request: Request): Promise<StoreDistributor | null> {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const slug = slugFromHost(host) || readCookie(request, REF_COOKIE);
  return getApprovedBySlug(slug);
}

// ---------- sesiuni panou ----------

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createLoginToken(distributorId: number, hours = 24): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const { error } = await supabase.from("distributor_sessions").insert({
    token_hash: hash(token),
    distributor_id: distributorId,
    kind: "login",
    expires_at: new Date(Date.now() + hours * 3600_000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return token;
}

/** Sesiune noua de 30 de zile pentru panou; intoarce tokenul pentru cookie. */
export async function createSession(distributorId: number): Promise<string | null> {
  const session = randomBytes(32).toString("base64url");
  const { error } = await supabase.from("distributor_sessions").insert({
    token_hash: hash(session),
    distributor_id: distributorId,
    kind: "session",
    expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
  });
  return error ? null : session;
}

// ---------- parola (email + parola) ----------

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${scryptSync(password, salt, 64).toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [alg, salt, h] = String(stored || "").split("$");
  if (alg !== "scrypt" || !salt || !h) return false;
  const expected = Buffer.from(h, "base64url");
  if (!expected.length) return false;
  // async: nu blocheaza serverul cat calculeaza (scrypt e lent intentionat)
  const actual = await scryptAsync(password, Buffer.from(salt, "base64url"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Hash fals, de aceeasi lungime ca unul real: contul inexistent costa la fel de mult timp.
const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(64).toString("base64url")}`;

/** Distribuitorul aprobat cu emailul si parola date, sau null. */
export async function distributorByPassword(email: string, password: string): Promise<{ id: number } | null> {
  const { data } = await supabase
    .from("distributors").select("id, password_hash, status")
    .eq("email", email.trim().toLowerCase()).eq("status", "approved").limit(1);
  const d = data?.[0];
  // verificam si cand nu exista contul, ca timpul de raspuns sa nu tradeze cine e distribuitor
  const ok = await verifyPassword(password, d?.password_hash || DUMMY_HASH);
  return d && ok ? { id: d.id } : null;
}

/** Schimba linkul din email (o singura folosire) pe o sesiune de 30 de zile. */
export async function exchangeLoginToken(token: string): Promise<string | null> {
  if (!token || token.length < 20) return null;
  // stergerea intoarce randul: doar cererea care l-a sters primeste sesiunea (o singura folosire, si in cursa)
  const { data } = await supabase
    .from("distributor_sessions").delete()
    .eq("token_hash", hash(token)).eq("kind", "login")
    .select("distributor_id, expires_at").maybeSingle();
  if (!data || new Date(data.expires_at).getTime() < Date.now()) return null;
  return createSession(data.distributor_id);
}

/** Distribuitorul logat in panou (doar daca e inca aprobat), sau null. */
export async function sessionDistributor(request: Request): Promise<Distributor & Record<string, unknown> | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const { data: s } = await supabase
    .from("distributor_sessions").select("distributor_id, expires_at")
    .eq("token_hash", hash(token)).eq("kind", "session").maybeSingle();
  if (!s || new Date(s.expires_at).getTime() < Date.now()) return null;
  const { data: d } = await supabase.from("distributors").select("*").eq("id", s.distributor_id).maybeSingle();
  if (!d || d.status !== "approved") return null;
  return d;
}

export function readSessionToken(request: Request): string {
  return readCookie(request, SESSION_COOKIE) || "";
}

/** Inchide toate sesiunile si linkurile de intrare ale distribuitorului, in afara de cea curenta. */
export async function deleteOtherSessions(distributorId: number, keepToken: string): Promise<void> {
  let q = supabase.from("distributor_sessions").delete().eq("distributor_id", distributorId);
  if (keepToken) q = q.neq("token_hash", hash(keepToken));
  await q;
}

export async function deleteSession(request: Request): Promise<void> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await supabase.from("distributor_sessions").delete().eq("token_hash", hash(token));
}

/** Atributele cookie-ului de sesiune: pe tot olivox.ro (si subdomenii) in productie. */
export function sessionCookie(request: Request, value: string, maxAge: number): string {
  const host = request.headers.get("host") || "";
  const prod = /(^|\.)olivox\.ro$/.test(host.split(":")[0]);
  return [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(prod ? ["Secure", "Domain=.olivox.ro"] : []),
  ].join("; ");
}

// ---------- emailuri ----------

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function send(to: string, subject: string, body: string) {
  if (!process.env.RESEND_API_KEY) return;
  const config = await getSiteConfig();
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: config.emailFrom || "Olivox <no-reply@olivox.ro>",
    to,
    replyTo: config.emailOrders || config.emailAdmin || undefined,
    subject,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e2820;line-height:1.6">${body}
<hr style="border:none;border-top:1px solid #e2dac3;margin:24px 0"/><p style="font-size:12px;color:#6d7669">olivox.ro — rețeaua de distribuitori Snep</p></div>`,
  });
  if (error) throw new Error(error.message);
}

const button = (href: string, text: string) =>
  `<p style="margin:22px 0"><a href="${href}" style="display:inline-block;padding:12px 24px;background:#2f4a36;color:#fff;text-decoration:none;border-radius:6px;font-weight:700">${text}</a></p>`;

/** Email de bun venit la aprobare: linkul magazinului + intrarea in panou (link valabil 7 zile). */
export async function sendWelcomeEmail(d: { id: number; name: string; email: string; slug: string }) {
  const token = await createLoginToken(d.id, 24 * 7);
  const first = d.name.split(" ")[0] || d.name;
  const phone = (await getSiteConfig()).phone;
  await send(d.email, `Bun venit în echipa Olivox, ${first}! Magazinul tău e gata`, `
<h2 style="color:#2f4a36;margin:0 0 12px">★ Felicitări, ${esc(first)}!</h2>
<p>Cererea ta a fost aprobată. Magazinul tău online este:</p>
<p style="font-size:20px;font-weight:700"><a href="${storeUrl(d.slug)}" style="color:#b8873a">${d.slug}.olivox.ro</a></p>
<div style="margin:20px 0;padding:16px 18px;border:2px solid #b8873a;border-radius:8px;background:#fbf7ee">
<p style="margin:0 0 8px;font-weight:700;color:#2f4a36">Important: pentru a continua procesul de înscriere</p>
<p style="margin:0 0 8px">trebuie să te înregistrezi și pe pagina mySnep, la adresa:<br/><a href="${MYSNEP_REGISTER_URL}" style="color:#b8873a;font-weight:700">www.mysnep.com/ro/400178409</a></p>
<p style="margin:0 0 8px">Acolo apeși butonul <strong>„Vreau să mă înregistrez ca Responsabil”</strong>.</p>
<p style="margin:0">Dacă nu reușești, facem împreună acest pas — răspunde la acest email${phone ? ` sau sună-ne la <a href="tel:${esc(phone)}" style="color:#2f4a36;font-weight:700">${esc(phone)}</a>` : " sau sună-ne"}.</p>
</div>
<p>Trimite acest link prietenilor, clienților și urmăritorilor tăi (Facebook, Instagram, TikTok, WhatsApp). Comenzile plasate prin el îți vin pe email.</p>
<p>În panoul tău vezi comenzile, le schimbi statusul și îți completezi profilul (poză, WhatsApp, câteva cuvinte despre tine):</p>
${button(`${BASE_URL}/panou?t=${token}`, "Intră în panoul meu")}
<p style="font-size:13px;color:#6d7669">Linkul de mai sus e valabil 7 zile. După aceea intri oricând de pe <a href="${BASE_URL}/panou">olivox.ro/panou</a>, cu adresa ta de email.</p>
<div style="margin:20px 0;padding:14px 18px;border:1px solid #e2dac3;border-radius:8px;background:#f8f6f0">
<p style="margin:0 0 6px;font-weight:700;color:#2f4a36">Intrarea în panou cu email și parolă</p>
<p style="margin:0 0 6px">După prima intrare cu butonul de mai sus, mergi în panou la <strong>Profil → Parola de acces</strong> și setează-ți o parolă (o scrii de două ori).</p>
<p style="margin:0">De atunci intri oricând de pe <a href="${BASE_URL}/admin" style="color:#2f4a36;font-weight:700">olivox.ro/admin</a> sau <a href="${storeUrl(d.slug)}/admin" style="color:#2f4a36;font-weight:700">${d.slug}.olivox.ro/admin</a>, cu <strong>utilizator: ${esc(d.email)}</strong> și parola ta.</p>
</div>
<p>Înainte de prima vânzare, citește instrucțiunile pentru distribuitori: regulile de respectat, ce faci când primești o comandă, cum vorbești cu clientul și cum vinzi mai mult.</p>
${button(`${BASE_URL}${GUIDE_PATH}`, "Citește instrucțiunile")}
<p style="font-size:13px;color:#6d7669">Nu vinde produsele pe eMAG, OLX sau alte marketplace-uri — regulamentul Snep nu permite.</p>`);
}

export async function sendLoginEmail(d: { id: number; name: string; email: string }) {
  const token = await createLoginToken(d.id, 24);
  await send(d.email, "Linkul tău de intrare în panoul Olivox", `
<p>Salut, ${esc(d.name.split(" ")[0] || d.name)}!</p>
<p>Apasă butonul ca să intri în panoul tău de distribuitor:</p>
${button(`${BASE_URL}/panou?t=${token}`, "Intră în panou")}
<p style="font-size:13px;color:#6d7669">Linkul e valabil 24 de ore și merge o singură dată. Dacă nu tu l-ai cerut, ignoră acest email.</p>`);
}

/** Comanda noua venita prin magazinul distribuitorului. */
export async function sendDistributorOrderEmail(d: StoreDistributor, o: {
  order_id: number; customer_name: string; customer_phone: string; customer_email?: string; address: string;
  postal_code?: string; birth_date?: string; observations?: string; order_value?: number; shipping_cost?: number;
  lines: { name: string; quantity: number; total?: number }[];
}) {
  const rows = o.lines.map((l) => `<tr><td style="padding:6px 0">${esc(l.name)}</td><td style="text-align:right;white-space:nowrap">× ${l.quantity}${l.total ? ` — ${l.total} RON` : ""}</td></tr>`).join("");
  const wa = o.customer_phone.replace(/\D/g, "").replace(/^0/, "40");
  await send(d.email, `Comandă nouă #${o.order_id} în magazinul tău — ${o.customer_name}`, `
<h2 style="color:#2f4a36;margin:0 0 12px">★ Comandă nouă #${o.order_id}</h2>
<p>Ai primit o comandă prin magazinul tău <strong>${d.slug}.olivox.ro</strong>. Contactează clientul, confirmă comanda și trimite-i linkul de plată Snep.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
<tr><td style="padding:6px 0;border-top:1px solid #e2dac3">Transport</td><td style="text-align:right;border-top:1px solid #e2dac3">${o.shipping_cost ? `${o.shipping_cost} RON` : "Gratuit"}</td></tr>
${o.order_value ? `<tr><td style="padding:6px 0"><strong>Total de plată</strong></td><td style="text-align:right"><strong>${o.order_value} RON</strong></td></tr>` : ""}
</table>
<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:14px">
<tr><td style="padding:4px 0;color:#6d7669;width:110px">Client</td><td><strong>${esc(o.customer_name)}</strong></td></tr>
<tr><td style="padding:4px 0;color:#6d7669">Telefon</td><td><a href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a> · <a href="https://wa.me/${wa}">WhatsApp</a></td></tr>
${o.customer_email ? `<tr><td style="padding:4px 0;color:#6d7669">Email</td><td>${esc(o.customer_email)}</td></tr>` : ""}
${o.birth_date ? `<tr><td style="padding:4px 0;color:#6d7669">Data nașterii</td><td>${esc(o.birth_date)}</td></tr>` : ""}
<tr><td style="padding:4px 0;color:#6d7669">Adresa</td><td>${esc(o.address)}${o.postal_code ? `, ${esc(o.postal_code)}` : ""}</td></tr>
${o.observations ? `<tr><td style="padding:4px 0;color:#6d7669">Observații</td><td>${esc(o.observations)}</td></tr>` : ""}
</table>
${button(`${BASE_URL}/panou?comanda=${o.order_id}`, "Vezi comanda în panou")}`);
}

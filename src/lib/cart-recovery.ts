// Recuperarea cosurilor abandonate (server). Fara cod de reducere: linkul doar reface cosul.
//
// Starea trimiterilor sta in abandoned_carts.snapshot.recovery (fara coloane noi in baza):
//   { email_sent_at, sms_sent_at, opened_at }
// /api/orders/log-abandoned o pastreaza cand clientul revine si cosul se actualizeaza,
// deci fiecare cos primeste cel mult un email si un SMS.
// snapshot.distributor_slug = magazinul distribuitorului pe care a fost lasat cosul;
// linkul de recuperare duce inapoi acolo (comanda ramane a distribuitorului).

import { createHmac, timingSafeEqual } from "crypto";

export interface RecoveryState {
  email_sent_at?: string;
  sms_sent_at?: string;
  opened_at?: string;
}

const secret = () => process.env.CRON_SECRET || process.env.SUPABASE_SECRET_KEY || "olivox-recovery";
const sign = (id: number) => createHmac("sha256", secret()).update(`cart:${id}`).digest("base64url").slice(0, 16);

/** Tokenul din link: „<id>.<semnatura>”; nu se poate ghici pentru alt cos. */
export const recoveryToken = (id: number) => `${id}.${sign(id)}`;

export function cartIdFromToken(token: string | null | undefined): number | null {
  const m = /^(\d{1,10})\.([A-Za-z0-9_-]{16})$/.exec(token || "");
  if (!m) return null;
  const id = Number(m[1]);
  const a = Buffer.from(m[2]);
  const b = Buffer.from(sign(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

/** Ultimele 10 cifre (07xxxxxxxx), ca in normalized_phone. */
export function phoneKey(raw: string | null | undefined): string | null {
  const d = String(raw || "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? d : null;
}

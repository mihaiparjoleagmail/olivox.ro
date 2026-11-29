import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { isEmail } from "@/lib/distributors";
import {
  PASSWORD_MAX, PASSWORD_MIN, createSession, distributorByPassword, hashPassword, readSessionToken, sessionCookie, sessionDistributor, deleteOtherSessions,
} from "@/lib/distributors-server";

// POST {email, password}: intrare in panou cu email + parola (din /panou sau /admin).
// PUT {password, confirm}: distribuitorul logat isi seteaza / schimba parola.

// Limita simpla de incercari gresite (per IP + email, in memoria instantei).
const fails = new Map<string, { n: number; until: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (!isEmail(email) || !password) return NextResponse.json({ error: "Scrie emailul și parola." }, { status: 400 });
  if (password.length > PASSWORD_MAX) return NextResponse.json({ error: "Email sau parolă greșită." }, { status: 401 });
  // curatam intrarile expirate, ca harta sa nu creasca la nesfarsit
  if (fails.size > 5000) for (const [k, v] of fails) if (v.until < Date.now()) fails.delete(k);

  const key = `${request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?"}|${email}`;
  const f = fails.get(key);
  if (f && f.n >= MAX_FAILS && f.until > Date.now()) {
    return NextResponse.json({ error: "Prea multe încercări greșite. Încearcă peste 15 minute sau intră cu linkul pe email." }, { status: 429 });
  }

  const d = await distributorByPassword(email, password).catch(() => null);
  if (!d) {
    fails.set(key, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + LOCK_MS });
    return NextResponse.json({ error: "Email sau parolă greșită." }, { status: 401 });
  }
  fails.delete(key);
  const session = await createSession(d.id);
  if (!session) return NextResponse.json({ error: "Nu am putut deschide sesiunea. Încearcă din nou." }, { status: 500 });
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookie(request, session, 30 * 86400));
  return res;
}

export async function PUT(request: Request) {
  const d = await sessionDistributor(request);
  if (!d) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const password = String(body?.password || "");
  const confirm = String(body?.confirm || "");
  if (password.length < PASSWORD_MIN) return NextResponse.json({ error: `Parola trebuie să aibă cel puțin ${PASSWORD_MIN} caractere.` }, { status: 400 });
  if (password.length > PASSWORD_MAX) return NextResponse.json({ error: `Parola poate avea cel mult ${PASSWORD_MAX} de caractere.` }, { status: 400 });
  if (password !== confirm) return NextResponse.json({ error: "Cele două parole nu sunt la fel. Scrie-le din nou." }, { status: 400 });
  const { error } = await supabase.from("distributors").update({ password_hash: hashPassword(password) }).eq("id", d.id);
  if (error) {
    const missing = /password_hash/.test(error.message);
    return NextResponse.json({ error: missing ? "Parolele nu sunt încă activate pe site (lipsește coloana password_hash)." : error.message }, { status: 500 });
  }
  // parola noua: celelalte sesiuni deschise (alte dispozitive, linkuri vechi) se inchid
  await deleteOtherSessions(d.id, readSessionToken(request));
  return NextResponse.json({ ok: true });
}

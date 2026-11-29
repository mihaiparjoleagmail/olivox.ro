import { NextResponse } from "next/server";
import { readMysnepSettings, refreshMysnepSession, sessionAlive, writeMysnepSettings } from "@/lib/mysnep-session";
import { normalizeCookies } from "@/lib/mysnep";

// Butonul „Conectează-te la mysnep” din Admin -> Setari -> mysnep.
// POST {username?, password?}: salveaza datele (parola doar daca e completata),
// se logheaza pe mysnep si pastreaza cookie-ul de sesiune. GET: starea sesiunii.

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const [user, pass] = atob(auth.slice(6)).split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}

export async function GET(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const s = await readMysnepSettings();
  const cookies = normalizeCookies(s.cookies);
  return NextResponse.json({
    username: s.username || "",
    has_password: !!s.password,
    logged_in_at: s.logged_in_at || null,
    alive: cookies ? await sessionAlive(cookies) : false,
  });
}

export async function POST(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const patch: { username?: string; password?: string } = {};
  if (typeof body.username === "string" && body.username.trim()) patch.username = body.username.trim();
  if (typeof body.password === "string" && body.password) patch.password = body.password;
  if (Object.keys(patch).length) await writeMysnepSettings(patch);

  const r = await refreshMysnepSession();
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, logged_in_at: new Date().toISOString() });
}

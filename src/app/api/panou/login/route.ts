import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { isEmail } from "@/lib/distributors";
import { sendLoginEmail } from "@/lib/distributors-server";

// Cere linkul de intrare in panou. Raspunsul e acelasi indiferent daca emailul
// exista, ca sa nu se poata afla cine e distribuitor.
const lastHit = new Map<string, number>();

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = String(body?.email || "").trim().toLowerCase();
  if (!isEmail(email)) return NextResponse.json({ error: "Adresa de email nu pare corectă." }, { status: 400 });

  const key = `${request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?"}|${email}`;
  if (Date.now() - (lastHit.get(key) || 0) < 60_000) {
    return NextResponse.json({ error: "Ți-am trimis deja un link. Verifică emailul (și folderul Spam) sau încearcă peste un minut." }, { status: 429 });
  }
  lastHit.set(key, Date.now());

  const { data } = await supabase.from("distributors").select("id, name, email, status").eq("email", email).eq("status", "approved").limit(1);
  if (data && data[0]) {
    try { await sendLoginEmail(data[0]); } catch (e) { console.error("panou login email:", e); }
  }
  return NextResponse.json({ ok: true });
}

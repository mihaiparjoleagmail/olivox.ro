import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { invalidateSiteConfigCache } from "@/lib/site-config";

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const decoded = atob(auth.slice(6));
  const [user, pass] = decoded.split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}

export async function GET(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data } = await supabase
    .from("settings")
    .select("key, value")
    .in("key", ["fancourier", "sameday", "fgo", "pixels", "site_config", "whatsapp", "addon_groups", "homepage_active", "mysnep"]);

  const settings: Record<string, unknown> = {};
  data?.forEach((row) => {
    try { settings[row.key] = JSON.parse(row.value); } catch { settings[row.key] = row.value; }
  });

  if (settings.mysnep && typeof settings.mysnep === "object") {
    const { password, ...rest } = settings.mysnep as Record<string, unknown>;
    settings.mysnep = { ...rest, has_password: !!password };
  }

  return NextResponse.json(settings);
}

export async function POST(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();

  for (const [key, raw] of Object.entries(body)) {
    let value = raw;
    if (key === "mysnep" && raw && typeof raw === "object") {
      // utilizator/parola/cookie: ce lipseste sau e gol ramane cum era (parola nu vine din browser)
      const { data: cur } = await supabase.from("settings").select("value").eq("key", "mysnep").maybeSingle();
      let prev: Record<string, unknown> = {};
      try { prev = cur?.value ? JSON.parse(cur.value) : {}; } catch {}
      const next: Record<string, unknown> = { ...prev };
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (k === "has_password") continue;
        // doar campurile editabile din pagina; golul nu sterge nimic (parola nu vine din browser)
        if (!["username", "password", "cookies"].includes(k)) continue;
        if (typeof v === "string" && v.trim() === "") continue;
        next[k] = v;
      }
      value = next;
    }
    const jsonValue = JSON.stringify(value);
    await supabase
      .from("settings")
      .upsert({ key, value: jsonValue }, { onConflict: "key" });
  }

  if (Object.prototype.hasOwnProperty.call(body, "site_config")) {
    await invalidateSiteConfigCache();
  }

  return NextResponse.json({ success: true });
}

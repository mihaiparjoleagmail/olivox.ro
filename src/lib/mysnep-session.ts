/**
 * Sesiunea mysnep fara cookie copiat de mana.
 *
 * In Admin -> Setari -> mysnep se salveaza o singura data utilizatorul si
 * parola contului de distribuitor. Site-ul se logheaza singur pe mysnep.com
 * (acelasi formular ca in browser: POST /login-incaricato.html cu azione=login;
 * din dec. 2026 /login.html e doar pentru clienti si respinge codul de distribuitor), pune
 * limba romana si tara Romania (preturi in RON) si pastreaza cookie-ul
 * PHPSESSID rezultat in setari. Cand sesiunea expira, sincronizarea o
 * reinnoieste automat inainte sa citeasca preturile.
 *
 * Doar pe server (citeste parola din tabela settings).
 */
import { Agent, fetch as undiciFetch } from "undici";
import { supabaseAdmin as supabase } from "./supabase-admin";
import { normalizeCookies } from "./mysnep";

const BASE = "https://www.mysnep.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";
const KEY = "mysnep";
/** Intrarea distribuitorilor („Accedi come incaricato”), cu codul de identificare. */
const LOGIN = "/login-incaricato.html";

export interface MysnepSettings { cookies?: string; username?: string; password?: string; logged_in_at?: string }

export async function readMysnepSettings(): Promise<MysnepSettings> {
  const { data } = await supabase.from("settings").select("value").eq("key", KEY).maybeSingle();
  if (!data?.value) return {};
  try { const v = typeof data.value === "string" ? JSON.parse(data.value) : data.value; return v && typeof v === "object" ? v : {}; } catch { return {}; }
}

export async function writeMysnepSettings(patch: MysnepSettings): Promise<void> {
  const cur = await readMysnepSettings();
  await supabase.from("settings").upsert({ key: KEY, value: JSON.stringify({ ...cur, ...patch }) }, { onConflict: "key" });
}

/** Cookie jar minimal: numele -> valoarea, din Set-Cookie. */
class Jar {
  private c = new Map<string, string>();
  constructor(initial = "") {
    for (const part of initial.split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k && v.length) this.c.set(k, v.join("="));
    }
  }
  take(headers: { getSetCookie?: () => string[]; get(name: string): string | null }) {
    const list = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : (headers.get("set-cookie") || "").split(/,(?=\s*[A-Za-z0-9_-]+=)/);
    for (const line of list) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      if (i > 0) {
        const k = pair.slice(0, i).trim();
        const v = pair.slice(i + 1).trim();
        if (!v || v === "deleted") this.c.delete(k); else this.c.set(k, v);
      }
    }
  }
  toString() { return [...this.c].map(([k, v]) => `${k}=${v}`).join("; "); }
}

async function request(agent: Agent, jar: Jar, path: string, form?: Record<string, string>) {
  let url = `${BASE}${path}`;
  let body: string | undefined = form ? new URLSearchParams(form).toString() : undefined;
  let method = form ? "POST" : "GET";
  // redirecturile le urmam de mana, ca sa prindem cookie-urile puse pe drum
  for (let hop = 0; hop < 6; hop++) {
    const r = await undiciFetch(url, {
      method,
      body,
      redirect: "manual",
      dispatcher: agent,
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": UA,
        "Accept-Language": "ro-RO,ro;q=0.9,it;q=0.8",
        Connection: "close",
        Referer: `${BASE}${LOGIN}`,
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(jar.toString() ? { Cookie: jar.toString() } : {}),
      },
    });
    jar.take(r.headers);
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) {
      await r.arrayBuffer().catch(() => null);
      url = new URL(loc, url).toString();
      method = "GET";
      body = undefined;
      continue;
    }
    return r.text();
  }
  return "";
}

const hasLoginForm = (html: string) => /name=["']?Password/i.test(html);

/**
 * Pagina e a unui utilizator logat: are iesire din cont sau antetul site-ului fara butonul
 * „Accedi come incaricato”, pe care il vad doar vizitatorii.
 */
export function looksLoggedIn(html: string): boolean {
  if (hasLoginForm(html)) return false;
  return /logout|\besci\b|deconect/i.test(html) || (html.includes("header--main") && !html.includes("header--incaricati"));
}

/** Logare pe mysnep cu utilizator + parola; intoarce cookie-ul de sesiune. */
export async function loginMysnep(username: string, password: string): Promise<{ ok: true; cookies: string } | { ok: false; error: string }> {
  if (!username || !password) return { ok: false, error: "Completează utilizatorul și parola de mysnep." };
  const agent = new Agent({ connect: { timeout: 8000 }, headersTimeout: 15000, bodyTimeout: 15000 });
  const jar = new Jar();
  try {
    const form = await request(agent, jar, LOGIN);
    if (!hasLoginForm(form)) return { ok: false, error: "mysnep și-a schimbat pagina de autentificare. Datele tale pot fi corecte; trebuie actualizată conectarea din site." };
    const raspuns = await request(agent, jar, LOGIN, { azione: "login", redirect_to: "", Username: username, Password: password });
    // limba romana + tara Romania, ca in browser (preturi in RON)
    await request(agent, jar, "/templates/frontend/custom/includes/cambia_lingua.php", { azione: "cambia_lingua", ID_nuova_lingua: "2", ID_nazione_registrazione: "", pagina_di_provenienza: "/" });
    await request(agent, jar, "/templates/frontend/custom/includes/cambia_nazionev.php", { azione: "cambia_nazionev", ID_nazionev: "2", pagina_di_provenienza: "/" });
    const home = await request(agent, jar, "/");
    if (!looksLoggedIn(home) && !hasLoginForm(raspuns)) return { ok: false, error: "mysnep a răspuns altfel decât de obicei după autentificare. Încearcă din nou; dacă se repetă, trebuie actualizată conectarea din site." };
    if (!looksLoggedIn(home)) return { ok: false, error: "mysnep nu a acceptat utilizatorul sau parola. Verifică datele (sunt cele cu care intri pe mysnep.com)." };
    return { ok: true, cookies: jar.toString() };
  } catch (e) {
    return { ok: false, error: `Nu am putut ajunge la mysnep.com: ${e instanceof Error ? e.message : e}` };
  } finally {
    agent.close().catch(() => {});
  }
}

/** Sesiunea salvata mai merge? (o singura cerere, pagina principala) */
export async function sessionAlive(cookies: string): Promise<boolean> {
  if (!cookies) return false;
  const agent = new Agent({ connect: { timeout: 8000 }, headersTimeout: 15000, bodyTimeout: 15000 });
  try {
    const html = await request(agent, new Jar(cookies), "/");
    return looksLoggedIn(html);
  } catch {
    return true; // nu stim — lasam scanarea sa decida, ca inainte
  } finally {
    agent.close().catch(() => {});
  }
}

/** Logare cu datele salvate si pastrarea noului cookie in setari. */
export async function refreshMysnepSession(): Promise<{ ok: true; cookies: string } | { ok: false; error: string }> {
  const s = await readMysnepSettings();
  const r = await loginMysnep(s.username || "", s.password || "");
  if (r.ok) await writeMysnepSettings({ cookies: r.cookies, logged_in_at: new Date().toISOString() });
  return r;
}

/**
 * Cookie-ul pentru sincronizare: cel salvat daca mai e valid; altfel, daca
 * avem utilizator + parola, ne logam singuri. Rezerva: env MYSNEP_COOKIES.
 */
// O sesiune verificata recent nu se mai verifica la fiecare lot al sincronizarii
// (fiecare lot e o cerere separata), iar o singura relogare ruleaza odata.
const FRESH_MS = 10 * 60_000;
let lastOk: { cookies: string; at: number } | null = null;
let refreshing: Promise<{ ok: true; cookies: string } | { ok: false; error: string }> | null = null;

export async function getMysnepCookies(): Promise<string> {
  const s = await readMysnepSettings();
  const saved = normalizeCookies(s.cookies);
  const hasLogin = !!(s.username && s.password);
  if (saved && !hasLogin) return saved;
  const recent = (lastOk && lastOk.cookies === saved && Date.now() - lastOk.at < FRESH_MS) ||
    (s.logged_in_at && Date.now() - new Date(s.logged_in_at).getTime() < FRESH_MS);
  if (saved && (recent || (await sessionAlive(saved)))) {
    lastOk = { cookies: saved, at: Date.now() };
    return saved;
  }
  if (hasLogin) {
    refreshing ||= refreshMysnepSession().finally(() => { refreshing = null; });
    const r = await refreshing;
    if (r.ok) { lastOk = { cookies: r.cookies, at: Date.now() }; return r.cookies; }
  }
  return saved || normalizeCookies(process.env.MYSNEP_COOKIES);
}

// Completeaza O SINGURA DATA coloanele orders.county / localitate / strada (olivox)
// (si county, daca lipsea) din textul vechi `address`, pentru comenzile plasate
// inainte ca checkout-ul sa le scrie separat. De aici incolo checkout-ul si
// adminul scriu direct coloanele — nimic nu mai desface `address` la virgule.
//
// Partile se iau DE LA COADA: judet = ultima, localitate = penultima, restul =
// strada (strada clientului poate contine virgule: "bloc 4, etaj 2").
//
//   node scripts/backfill-adresa.mjs            -> doar afiseaza (dry run)
//   node scripts/backfill-adresa.mjs --scrie    -> scrie in baza
//   --tot                                        -> rescrie si randurile deja completate
import fs from "node:fs";

const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.SUPABASE_SECRET_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const SCRIE = process.argv.includes("--scrie"), TOT = process.argv.includes("--tot");

const parti = (s) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);
const fara = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const eCodPostal = (s) => /\d/.test(s) && s.length <= 10 && !/[a-z]{4,}/i.test(s);

function desface(o) {
  const addr = (o.address || "").trim();
  if (!addr || /^livrare digitala/i.test(addr)) return null;
  if (/^easybox:/i.test(addr)) {
    const p = parti(addr.replace(/^easybox:\s*/i, ""));
    if (p.length < 3) return null;
    return { county: o.county || "", localitate: p[p.length - 1], strada: p.slice(1, -1).join(", ") };
  }
  const p = parti(addr);
  const intl = o.country_code && o.country_code !== "RO";
  if (intl) {
    if (p.length < 4) return null;
    const judet = p[p.length - 2], localitate = p[p.length - 3];
    let rest = p.slice(0, -3), cod = "";
    if (rest.length >= 2 && eCodPostal(rest[rest.length - 1])) { cod = rest[rest.length - 1]; rest = rest.slice(0, -1); }
    return { county: o.county || judet, localitate, strada: rest.join(", ") };
  }
  if (p.length >= 3) return { county: o.county || p[p.length - 1], localitate: p[p.length - 2], strada: p.slice(0, -2).join(", ") };
  if (p.length === 2 && o.county && fara(p[1]) === fara(o.county)) return { county: o.county, localitate: "", strada: p[0] };
  return { county: o.county || "", localitate: "", strada: p.join(", ") };
}

const randuri = [];
for (let from = 0; ; from += 1000) {
  const r = await fetch(`${URL_}/rest/v1/orders?select=id,address,county,localitate,strada,postal_code&order=id&offset=${from}&limit=1000`, { headers: H });
  const d = await r.json();
  if (!Array.isArray(d)) throw new Error(JSON.stringify(d));
  randuri.push(...d);
  if (d.length < 1000) break;
}

let n = 0, ciudate = 0;
for (const o of randuri) {
  if (!TOT && (o.localitate || o.strada || o.county)) continue;
  const b = desface(o);
  if (!b) continue;
  if (p4(o)) ciudate++;
  n++;
  if (!SCRIE || p4(o)) console.log(o.id, "|", o.address, "\n   ->", JSON.stringify(b));
  if (SCRIE) {
    const r = await fetch(`${URL_}/rest/v1/orders?id=eq.${o.id}`, { method: "PATCH", headers: H, body: JSON.stringify(b) });
    if (!r.ok) console.error("EROARE", o.id, r.status, await r.text());
  }
}
function p4(o) { return (!o.country_code || o.country_code === "RO") && !/^easybox:/i.test(o.address || "") && parti(o.address).length > 3; }
console.log(`\n${randuri.length} comenzi, ${n} ${SCRIE ? "completate" : "de completat"}; ${ciudate} cu virgule in strada (afisate mai sus).`);

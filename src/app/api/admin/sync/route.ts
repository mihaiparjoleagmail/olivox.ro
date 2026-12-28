import { NextResponse } from "next/server";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { getMysnepCookies } from "@/lib/mysnep-session";
import { fetchSupplierPrice, fetchSupplierCatalog, fetchCategoryUrls, normalizeName, supplierId, type SupplierProduct } from "@/lib/mysnep";
import { displayPrice } from "@/lib/price";
import { variantInfo } from "@/lib/variants";

/**
 * Cate categorii mysnep se citesc intr-o singura executie de functie. Sub
 * Vercel, dupa in jur de 40 de cereri catre mysnep in aceeasi executie, ceva
 * se blocheaza mereu in acelasi loc (verificat exhaustiv: nu e continutul,
 * nu e reteaua catre mysnep — acelasi tur cerut izolat merge instant).
 * Clientul cere planul de loturi, apoi bate fiecare lot cu un POST separat —
 * fiecare fiind o executie noua, sub pragul care declanseaza blocajul.
 */
const CATEGORY_BATCH_SIZE = 5;

/**
 * Variantele (arome, parfumuri...) nu au card in listari, doar pagina proprie. Ele
 * intra in plan ca "varianta:<id produs>", in loturi separate, citite cate 4 odata.
 */
const VARIANT_PREFIX = "varianta:";
const VARIANT_BATCH_SIZE = 20;

async function readVariants(ids: number[], cookies: string, onRead: (n: number, name: string) => void): Promise<SupplierProduct[]> {
  const { data, error } = await supabase.from("products").select("id, name, sku, source_url").in("id", ids);
  if (error) throw error;
  const rows = data || [];
  const out: SupplierProduct[] = [];
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < rows.length) {
      const p = rows[next++];
      const r = await fetchSupplierPrice(p.source_url, cookies);
      onRead(++done, p.name);
      // Ce nu s-a putut citi se reia la comparatie, impreuna cu celelalte negasite.
      if (r.ok) out.push({
        sku: String(p.sku || ""), name: p.name, url: p.source_url, price: r.price,
        distributorPrice: r.distributorPrice ?? null, available: r.available ?? null, category: "",
      });
    }
  }));
  return out;
}

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "olivox2026!";

export const maxDuration = 300;
// mysnep e in Italia; functia rula implicit in iad1 (SUA) — fiecare din cele
// ~40-90 cereri facea o runda transatlantica, iar dupa un numar de cereri
// rapide conexiunea inceta sa mai raspunda (verificat: se opreste mereu la
// acelasi punct, indiferent de fix-urile de timeout/heartbeat). Rulam mai
// aproape de furnizor.
export const preferredRegion = "fra1";

function checkAuth(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const decoded = atob(auth.slice(6));
  const [user, pass] = decoded.split(":");
  return user === ADMIN_USER && pass === ADMIN_PASS;
}


interface ProductRow {
  id: number;
  name: string;
  slug: string;
  sku: string | null;
  price: number | null;
  source_url: string | null;
  category_slugs: string[] | null;
  stock_status: string | null;
}

/** Cheia sub care se pastreaza ultimul rezultat de scanare. */
const SYNC_KEY = "mysnep_sync";

async function loadLastScan(): Promise<unknown | null> {
  const { data } = await supabase.from("settings").select("value").eq("key", SYNC_KEY).maybeSingle();
  if (!data?.value) return null;
  try { return JSON.parse(data.value); } catch { return null; }
}

async function saveScan(result: unknown): Promise<void> {
  await supabase.from("settings").upsert({ key: SYNC_KEY, value: JSON.stringify(result) }, { onConflict: "key" });
}

/**
 * GET fara parametri — ultimul rezultat de scanare, ca pagina sa il arate fara
 * sa mai bata mysnep. GET ?url=... — diagnostic pe o singura pagina de produs.
 */
export async function GET(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  let target = searchParams.get("url");
  const id = searchParams.get("id");

  if (!target && !id) {
    return NextResponse.json({ scan: await loadLastScan() });
  }
  if (!target && id) {
    const { data } = await supabase.from("products").select("source_url").eq("id", Number(id)).maybeSingle();
    target = data?.source_url || null;
  }
  if (!target) return NextResponse.json({ error: "Lipseste url sau id" }, { status: 400 });

  const cookies = await getMysnepCookies();
  if (!cookies) {
    return NextResponse.json({ error: "Nu exista sesiune mysnep. In Setari -> mysnep completeaza utilizatorul si parola si apasa „Conecteaza-te”." }, { status: 400 });
  }

  const result = await fetchSupplierPrice(target, cookies);
  return NextResponse.json({ url: target, ...result });
}

/**
 * Deduce ce categorie de-a noastra corespunde fiecarei categorii mysnep,
 * numarand cum sunt incadrate produsele pe care le avem deja. Asa produsele noi
 * importate ajung singure in categoria potrivita, fara tabel scris de mana.
 */
function buildCategoryMap(
  ours: ProductRow[],
  match: (p: ProductRow) => SupplierProduct | null
): Record<string, string> {
  const votes: Record<string, Record<string, number>> = {};
  for (const p of ours) {
    // Aceeasi potrivire ca la comparatie (nume, apoi cod). Cautarea directa
    // dupa cod in harta furnizorului nu mai merge: cheia ei include si numele,
    // ca sa incapa variantele de marime cu acelasi cod.
    const sup = match(p);
    if (!sup || !sup.category) continue;
    for (const slug of p.category_slugs || []) {
      votes[sup.category] ||= {};
      votes[sup.category][slug] = (votes[sup.category][slug] || 0) + 1;
    }
  }
  const map: Record<string, string> = {};
  for (const [mysnepCat, tally] of Object.entries(votes)) {
    const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    if (best) map[mysnepCat] = best[0];
  }
  return map;
}

/**
 * Codul nostru e "40" + linia + numarul articolului (ex: 4000371, 4072206).
 * Pe unele categorii mysnep afiseaza doar partea de dupa "40" in listare.
 * Nu atingem codurile care nu urmeaza tiparul (deja scurte, gen 90050).
 */
function stripLinePrefix(sku: string): string | null {
  const base = sku.replace(/[A-Za-z]+$/, "");
  if (!/^\d+$/.test(base)) return null;
  return base.length > 5 && base.startsWith("40") ? base.slice(2) : null;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

interface SyncBatchBody {
  /** Lipseste = "da-mi planul de loturi". Prezent = "citeste-le pe astea". */
  categories?: string[];
  /** Ce s-a strans deja din loturile anterioare. */
  accumulated?: SupplierProduct[];
  failures?: string[];
  expired?: boolean;
  partial?: boolean;
  /** Acesta e ultimul lot — dupa el se face compararea completa si salvarea. */
  final?: boolean;
}

/**
 * POST — citeste catalogul furnizorului din paginile de categorie si il compara
 * cu al nostru. Nu schimba preturi, stoc sau continut: asta se face din /apply,
 * dupa confirmare. Singura scriere e linkul spre mysnep, cand cel vechi a murit.
 *
 * Doi pasi, controlati de client (vezi CATEGORY_BATCH_SIZE mai sus):
 *  1. POST fara `categories` in body -> intoarce planul de loturi (`{type:"plan"}`).
 *  2. POST cu `categories` (un lot) + ce s-a strans pana acum -> citeste DOAR
 *     categoriile alea; daca nu e ultimul lot intoarce ce s-a strans
 *     (`{type:"batch-done"}`), altfel face comparatia completa si salveaza
 *     (`{type:"done"}`, exact ca inainte).
 *
 * Raspuns NDJSON, ca bara de progres sa se miste in timp real.
 */
export async function POST(request: Request) {
  if (!checkAuth(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cookies = await getMysnepCookies();
  if (!cookies) {
    return NextResponse.json({ error: "Nu exista sesiune mysnep. In Setari -> mysnep completeaza utilizatorul si parola si apasa „Conecteaza-te”." }, { status: 400 });
  }

  const body: SyncBatchBody = await request.json().catch(() => ({}));

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n")); } catch {}
      };

      // Vercel taie conexiunea intre edge si functie daca nu trimitem nimic
      // o vreme (functia ruleaza in iad1, mysnep e in Italia — un singur
      // fetch mai lent decat pragul de inactivitate era destul sa opreasca
      // streamul la mijloc, fara eroare, chiar daca functia continua sa lucreze).
      const heartbeat = setInterval(() => send({ type: "heartbeat" }), 5000);

      try {
        if (!body.categories) {
          // Pasul 1: doar planul de loturi — cerere unica, ieftina, fara risc.
          send({ type: "start", label: "Se citesc categoriile de la furnizor..." });
          const categories = await fetchCategoryUrls(cookies);
          const batches: string[][] = [];
          for (let i = 0; i < categories.length; i += CATEGORY_BATCH_SIZE) {
            batches.push(categories.slice(i, i + CATEGORY_BATCH_SIZE));
          }
          // Toate variantele, in afara produsului principal, care are card in listare.
          const { data: vr, error: vErr } = await supabase
            .from("products").select("id, source_id, source_url, variants").not("variants", "is", null);
          if (vErr) throw vErr;
          const variantIds = (vr || [])
            .filter((p) => { const v = variantInfo(p.variants); return v && v.group !== p.source_id && p.source_url; })
            .map((p) => `${VARIANT_PREFIX}${p.id}`);
          for (let i = 0; i < variantIds.length; i += VARIANT_BATCH_SIZE) {
            batches.unshift(variantIds.slice(i, i + VARIANT_BATCH_SIZE));
          }
          send({ type: "plan", batches });
          return;
        }

        // Pasul 2: citim DOAR lotul cerut si il combinam cu ce a strans clientul.
        send({ type: "start", label: "Se citeste catalogul de la furnizor..." });

        const variantIds = body.categories.filter((c) => c.startsWith(VARIANT_PREFIX)).map((c) => Number(c.slice(VARIANT_PREFIX.length)));
        const categories = body.categories.filter((c) => !c.startsWith(VARIANT_PREFIX));

        const { products: batchProducts, expired: batchExpired, partial: batchPartial, failures: batchFailures } =
          await fetchSupplierCatalog(cookies, categories, (pages, _t, label) => {
            send({ type: "progress", stage: "catalog", pages, label });
          });

        if (variantIds.length) {
          const read = await readVariants(variantIds, cookies, (pages, label) => send({ type: "progress", stage: "catalog", pages, label }));
          for (const p of read) batchProducts.set(`${p.sku}::${normalizeName(p.name)}`, p);
        }

        const merged = new Map<string, SupplierProduct>();
        for (const p of body.accumulated || []) merged.set(`${p.sku}::${normalizeName(p.name)}`, p);
        for (const [key, p] of batchProducts.entries()) if (!merged.has(key)) merged.set(key, p);

        const failures = [...(body.failures || []), ...batchFailures];
        const expired = !!body.expired || batchExpired;
        const partial = !!body.partial || batchPartial;

        if (!body.final) {
          send({ type: "batch-done", supplierSoFar: [...merged.values()], failuresSoFar: failures, expiredSoFar: expired, partialSoFar: partial });
          return;
        }

        // Ultimul lot: comparatia completa, exact ca inainte, dar pe catalogul acumulat.
        const supplier = merged;

        if (expired) {
          send({
            type: "error",
            error: "Sesiunea mysnep a expirat în timpul citirii. Intră în Setări -> mysnep, apasă „Conectează-te” și pornește din nou sincronizarea.",
          });
          controller.close();
          return;
        }
        if (supplier.size === 0) {
          send({ type: "error", error: "Conectarea la mysnep e în regulă, dar nu s-a putut citi niciun produs: cel mai probabil și-au schimbat paginile, iar citirea lor trebuie actualizată în site. Nu s-a modificat nimic la noi." });
          controller.close();
          return;
        }

        send({ type: "progress", stage: "compare", pages: 0, label: `${supplier.size} produse citite — se compara cu catalogul nostru` });

        const { data, error } = await supabase
          .from("products")
          .select("id, name, slug, sku, price, source_url, category_slugs, stock_status")
          .order("name");
        if (error) throw error;
        const ours = (data || []) as ProductRow[];

        /*
         * Potrivirea produs-la-produs nu se poate face doar pe cod. La textilele
         * EaseLine furnizorul foloseste acelasi cod pentru toate marimile
         * ("GENUNCHIERA ... - L" si "- XXL" au amandoua 4000506) si le distinge
         * prin nume, in timp ce la noi codurile au sufix de marime (4000506MLP).
         * Deci: intai dupa id-ul din link (nu se schimba la redenumire), apoi pe
         * nume (unic si la ei, si la noi), apoi pe cod exact.
         */
        const supplierById = new Map<string, SupplierProduct>();
        const supplierByName = new Map<string, SupplierProduct>();
        const supplierBySku = new Map<string, SupplierProduct[]>();
        for (const sup of supplier.values()) {
          const sid = supplierId(sup.url);
          if (sid && !supplierById.has(sid)) supplierById.set(sid, sup);
          const n = normalizeName(sup.name);
          if (!supplierByName.has(n)) supplierByName.set(n, sup);
          const list = supplierBySku.get(sup.sku) || [];
          list.push(sup);
          supplierBySku.set(sup.sku, list);
        }

        const matchOurs = (p: ProductRow): SupplierProduct | null => {
          const ownId = supplierId(p.source_url);
          const byId = ownId ? supplierById.get(ownId) : undefined;
          if (byId) return byId;
          const byName = supplierByName.get(normalizeName(p.name));
          if (byName) return byName;
          if (!p.sku) return null;
          // Cod exact, dar doar cand la furnizor codul e al unui singur produs —
          // altfel am lega un produs de-al nostru de o marime aleatoare.
          const sku = String(p.sku);
          const exact = supplierBySku.get(sku);
          if (exact && exact.length === 1) return exact[0];
          // Pe multe categorii (aloe, uleiuri esentiale, ingrijire corp...) mysnep
          // afiseaza in listare codul fara prefixul nostru de linie "40"
          // (Cod: 00371 in loc de 4000371) — verificat manual pe pagina de produs
          // ("Codice prodotto : 00371"). Numele nici nu ajuta acolo, fiindca sunt
          // linii netraduse in romana pe mysnep. Incercam si varianta scurtata,
          // tot doar cand e unica la furnizor.
          const short = stripLinePrefix(sku);
          if (short) {
            const shortMatch = supplierBySku.get(short);
            if (shortMatch && shortMatch.length === 1) return shortMatch[0];
          }
          return null;
        };

        const matchedSupplier = new Set<string>();
        const categoryMap = buildCategoryMap(ours, matchOurs);

        const priceChanges: Array<{
          id: number; name: string; sku: string; url: string; slug: string; category: string;
          oldDisplay: number; newDisplay: number; newPrice: number;
        }> = [];
        const newProducts: Array<{
          sku: string; name: string; url: string; price: number | null;
          slug: string; category: string; available: boolean | null;
        }> = [];
        const missingProducts: Array<{
          id: number; name: string; sku: string | null; price: number | null;
          alreadyOut: boolean; renamedTo?: string | null; renamedUrl?: string | null;
          // slug + categoria, ca pagina sa poata face link catre produsul de pe site
          slug: string; category: string;
        }> = [];
        // Stocul nu se sincroniza deloc: produse aduse in aprilie ramaneau
        // "indisponibil" desi furnizorul le are pe stoc.
        const stockChanges: Array<{
          id: number; name: string; sku: string; url: string; slug: string; category: string;
          from: string; to: string;
        }> = [];
        let unchanged = 0;

        /*
         * Variantele (gramaje, arome, culori) nu au card propriu in listari, ci stau
         * in meniul altui produs. Ce nu gasim in listari cautam direct pe pagina lui,
         * cu pret si stoc; "disparut" e doar produsul a carui pagina nu mai exista.
         */
        const MAX_DIRECT = 25;
        const direct = new Map<number, SupplierProduct>();
        const gone = new Set<number>();
        const toCheck = ours.filter((p) => !matchOurs(p) && p.source_url);
        for (const p of toCheck.slice(0, MAX_DIRECT)) {
          send({ type: "progress", stage: "compare", pages: 0, label: `se verifica pagina: ${p.name}` });
          const r = await fetchSupplierPrice(p.source_url!, cookies);
          if (r.ok) {
            direct.set(p.id, {
              sku: String(p.sku || ""), name: p.name, url: p.source_url!, price: r.price,
              distributorPrice: r.distributorPrice ?? null, available: r.available ?? null, category: "",
            });
          } else if (r.reason === "gone") gone.add(p.id);
          else failures.push(`${p.name}: pagina nu a putut fi citita`);
        }
        if (toCheck.length > MAX_DIRECT) failures.push(`${toCheck.length - MAX_DIRECT} produse neverificate`);

        // Furnizorul reface uneori produsul sub alt link, iar cel vechi moare.
        // Il actualizam, ca trimiterile din admin sa ajunga la pagina corecta.
        let linksFixed = 0;

        for (const p of ours) {
          const listed = matchOurs(p);
          const sup = listed || direct.get(p.id);
          if (!sup) continue;
          if (listed) {
            matchedSupplier.add(`${listed.sku}::${normalizeName(listed.name)}`);
            const newId = supplierId(listed.url);
            if (newId && newId !== supplierId(p.source_url)) {
              const { error: linkErr } = await supabase
                .from("products").update({ source_url: listed.url, source_id: `A${newId}` }).eq("id", p.id);
              if (linkErr) failures.push(`${p.name}: linkul nou nu s-a salvat (${linkErr.message})`);
              else linksFixed++;
            }
          }
          const slug = p.slug;
          const category = (p.category_slugs || [])[0] || "";

          if (sup.available !== null) {
            const want = sup.available ? "in_stock" : "out_of_stock";
            const have = p.stock_status === "out_of_stock" ? "out_of_stock" : "in_stock";
            if (want !== have) {
              stockChanges.push({ id: p.id, name: p.name, sku: String(p.sku || sup.sku), url: sup.url, slug, category, from: have, to: want });
            }
          }

          if (sup.price == null) continue;
          const oldDisplay = displayPrice(p.price);
          const newDisplay = displayPrice(sup.price);
          if (newDisplay !== oldDisplay) {
            priceChanges.push({ id: p.id, name: p.name, sku: String(p.sku || sup.sku), url: sup.url, slug, category, oldDisplay, newDisplay, newPrice: sup.price });
          } else {
            unchanged++;
          }
        }

        // Ce a ramas nepotrivit la furnizor = produse pe care nu le avem.
        for (const [key, sup] of supplier.entries()) {
          if (matchedSupplier.has(key)) continue;
          {
            newProducts.push({
              sku: sup.sku,
              name: sup.name,
              url: sup.url,
              price: sup.price,
              slug: slugify(sup.name),
              category: categoryMap[sup.category] || "",
              available: sup.available,
            });
          }
        }

        // Furnizorul redenumeste coduri (4000236K -> 4000236, 4071100X -> 4071100).
        // Fara verificarea asta, acelasi produs apare si ca "disparut", si ca "nou",
        // iar utilizatorul l-ar sterge ca sa il reimporte imediat.
        const baseCode = (sku: string) => sku.replace(/[A-Za-z]+$/, "");
        const newBySku = new Map(newProducts.map((n) => [n.sku, n]));

        // Disparut = pagina lui nu mai exista la furnizor (verificat mai sus). Fara
        // link nu avem ce verifica, deci conteaza doar daca am citit tot catalogul.
        for (const p of ours) {
          if (matchOurs(p) || direct.has(p.id)) continue;
          if (p.source_url ? !gone.has(p.id) : partial) continue;
          const base = baseCode(String(p.sku));
          const renamed = base !== String(p.sku) ? newBySku.get(base) : undefined;
          missingProducts.push({
            id: p.id,
            name: p.name,
            sku: p.sku,
            price: p.price,
            alreadyOut: p.stock_status === "out_of_stock",
            renamedTo: renamed ? renamed.sku : null,
            renamedUrl: renamed ? renamed.url : null,
            slug: p.slug,
            category: (p.category_slugs || [])[0] || "",
          });
        }

        stockChanges.sort((a, b) => a.name.localeCompare(b.name, "ro"));
        priceChanges.sort((a, b) => a.name.localeCompare(b.name, "ro"));
        newProducts.sort((a, b) => a.name.localeCompare(b.name, "ro"));
        missingProducts.sort((a, b) => a.name.localeCompare(b.name, "ro"));

        const result = {
          scannedAt: new Date().toISOString(),
          partial: partial || failures.length > 0,
          failures,
          linksFixed,
          supplierTotal: supplier.size,
          ourTotal: ours.length,
          unchanged,
          priceChanges,
          stockChanges,
          newProducts,
          missingProducts,
        };
        // Se salveaza ca sa nu fie nevoie de rescanare cand treci de la preturi
        // la "ce e nou" sau cand redeschizi pagina.
        await saveScan(result);
        send({ type: "done", ...result });
      } catch (e) {
        send({ type: "error", error: e instanceof Error ? e.message : String(e) });
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

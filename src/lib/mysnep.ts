/**
 * Citirea preturilor de pe mysnep.com (platforma furnizorului).
 *
 * Pretul e vizibil doar cu sesiune de distribuitor: ca vizitator pagina nu
 * contine nicio cifra de pret. Sesiunea se tine intr-un cookie PHPSESSID, pus
 * din Admin -> Setari -> mysnep (sau, ca rezerva, din env MYSNEP_COOKIES).
 * Cookie-ul expira periodic — de aceea `fetchSupplierPrice` distinge explicit
 * intre "sesiune expirata" si "pret negasit", ca sa nu scriem preturi gresite.
 *
 * ATENTIE: pretul care ne intereseaza e cel de END USER (pretul de catalog
 * platit de client), nu pretul nostru de distribuitor. Pagina le afiseaza pe
 * amandoua in acelasi bloc — vezi `parseProductPrices`.
 */

// Folosim fetch() DIN pachetul undici, nu fetch() global — un `dispatcher`
// dintr-un undici instalat separat nu are garantie ca e recunoscut de
// instanta interna de undici din spatele fetch()-ului global al Node (dual
// package hazard: verificat, cu dispatcher pe fetch global, comportamentul
// a ramas identic — semn ca era pur si simplu ignorat).
import { Agent, fetch as undiciFetch } from "undici";

const BASE = "https://www.mysnep.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

/**
 * fetch() global nu are cum sa opreasca o conexiune blocata la faza de
 * conectare (TCP/TLS) — AbortSignal si Promise.race opresc doar asteptarea
 * noastra, nu si socket-ul de dedesubt, care ramane deschis. Verificat pe
 * productie: un Agent la nivel de MODUL (creat o singura data) tot se agata
 * dupa ~40 de cereri cumulate — semn ca Vercel reutilizeaza containerul
 * "cald" intre cereri apropiate, deci Agentul si pool-ul lui de conexiuni
 * supravietuiesc intre ce credeam ca sunt executii separate. De-aia se
 * construieste un Agent NOU la fiecare apel de nivel varf (fetchSupplierCatalog
 * etc.), inchis explicit la final — nu se mai poate acumula nimic intre
 * cereri HTTP diferite, indiferent daca containerul e reutilizat sau nu.
 */
function createAgent(): Agent {
  return new Agent({
    connect: { timeout: 6000 },
    headersTimeout: 12000,
    bodyTimeout: 12000,
    keepAliveTimeout: 3000,
  });
}

export interface PriceCandidate {
  /** Eticheta din stanga cifrei, exact cum apare in pagina. */
  label: string;
  value: number;
  currency: string;
  /** Textul brut din jur — folosit de endpointul de diagnostic. */
  context: string;
}

export interface SupplierPriceResult {
  ok: boolean;
  /** Pretul de catalog, cel platit de clientul final. */
  price: number | null;
  /** Pretul nostru de distribuitor — informativ, nu ajunge pe site. */
  distributorPrice?: number | null;
  currency: string;
  /** Toate cifrele de pret gasite, in ordinea din pagina. */
  candidates: PriceCandidate[];
  /** "expired" cand pagina s-a incarcat dar fara sesiune (nu are niciun pret). */
  reason?: "expired" | "not_found" | "gone" | "http_error" | "network";
  /** Stocul, din pagina produsului (null = nu scrie nimic). */
  available?: boolean | null;
  status?: number;
}

/**
 * Pe pagina logata, cifrele apar in format italian: "RON 209,51" sau
 * "209,51 RON". Punctul e separator de mii, virgula e zecimala.
 */
function parseAmount(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, "");
  if (!/\d/.test(cleaned)) return null;
  // 1.234,56 -> 1234.56 ; 209,51 -> 209.51 ; 209.51 -> 209.51
  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned;
  }
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Scoate tag-urile si normalizeaza spatiile, ca sa putem citi etichetele. */
function toText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|td|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&euro;/gi, "EUR")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t ]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Toate sumele cu moneda din pagina, cu eticheta care le precede. */
export function extractPriceCandidates(html: string): PriceCandidate[] {
  const text = toText(html);
  const out: PriceCandidate[] = [];
  // "RON 209,51" sau "209,51 RON" / LEI / EUR
  const re = /(?:(RON|LEI|EUR)\s*([\d][\d.,]*)|([\d][\d.,]*)\s*(RON|LEI|EUR))/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const currency = (m[1] || m[4] || "RON").toUpperCase();
    const value = parseAmount(m[2] || m[3] || "");
    if (value == null) continue;
    const before = text.slice(Math.max(0, m.index - 90), m.index);
    // Eticheta = ultima linie inainte de cifra (acolo scrie "Pret", "Pret public"...)
    const label = (before.split("\n").pop() || "").trim();
    out.push({
      label,
      value,
      currency: currency === "LEI" ? "RON" : currency,
      context: text.slice(Math.max(0, m.index - 90), m.index + 40).replace(/\n/g, " | ").trim(),
    });
  }
  return out;
}

/**
 * Pretul de pe pagina produsului (structura mysnep din dec. 2026):
 *
 *   <div class="pricerow--price" id="prezzo_articolo">RON 97,92</div>
 *   <div class="pricerow--price-strike">(RON 113,22)</div>
 *
 * Prima cifra e pretul NOSTRU de distribuitor; cea taiata e pretul de catalog,
 * platit de clientul final — acela ne intereseaza. Cand produsul nu are
 * discount, a doua lipseste si singura cifra e chiar pretul de catalog.
 * Kiturile configurabile au aceleasi doua cifre in <span class="pricefrom">.
 */
export interface ProductPrices {
  endUser: number | null;
  distributor: number | null;
  currency: string;
}

/** Partea paginii care descrie produsul insusi (fara meniu, cautare, recomandari). */
function productSection(html: string): string | null {
  const start = html.search(/<div class="scheda-prodotto[\s"]/i);
  if (start === -1) return null;
  const end = html.indexOf('id="modalImage"', start);
  return html.slice(start, end === -1 ? undefined : end);
}

function firstAmount(fragment: string): { value: number; currency: string } | null {
  const cleaned = fragment.replace(/&nbsp;/gi, " ");
  const m = /(RON|LEI|EUR)\s*([\d][\d.,]*)|([\d][\d.,]*)\s*(RON|LEI|EUR)/i.exec(cleaned);
  if (!m) return null;
  const value = parseAmount(m[2] || m[3] || "");
  if (value == null) return null;
  const cur = (m[1] || m[4] || "RON").toUpperCase();
  return { value, currency: cur === "LEI" ? "RON" : cur };
}

/**
 * Unele produse (parfumurile "inspirate", verificat pe profumi-ispirati) nu au
 * pret RON configurat pe mysnep si pagina afiseaza cifra in EUR — fara sa
 * schimbe eticheta. Fara filtrul asta, cifra in EUR ajungea scrisa direct ca
 * RON (ex: "EUR 25,71" citit ca "26 RON" in loc de pretul real, ~131 RON).
 * Mai bine "pret negasit" decat un pret gresit de 5x.
 */
function ronOnly(amt: { value: number; currency: string } | null): number | null {
  return amt && amt.currency === "RON" ? amt.value : null;
}

/**
 * Pretul de catalog + cel de distribuitor. Legatura se face pe cifra taiata:
 * daca exista, ea e pretul de catalog; daca nu, singura cifra e pretul de catalog.
 */
export function parseProductPrices(html: string): ProductPrices {
  const section = productSection(html);
  if (!section) return { endUser: null, distributor: null, currency: "RON" };

  let shown = firstAmount(/id="prezzo_articolo"[^>]*>([\s\S]{0,80}?)<\/div>/i.exec(section)?.[1] || "");
  let struck = firstAmount(/class="pricerow--price-strike"[^>]*>([\s\S]{0,80}?)<\/div>/i.exec(section)?.[1] || "");
  if (!shown) {
    const from = /class="pricefrom"[^>]*>([\s\S]{0,400}?)<\/p>/i.exec(section)?.[1] || "";
    shown = firstAmount(from);
    struck = firstAmount(/line-through[^>]*>([\s\S]{0,80}?)<\/span>/i.exec(from)?.[1] || "");
  }

  return {
    endUser: ronOnly(struck || shown),
    distributor: struck ? ronOnly(shown) : null,
    currency: "RON",
  };
}

/* =========================================================================
   CATALOGUL FURNIZORULUI
   Paginile de categorie contin, pentru fiecare produs, tot ce ne trebuie:
   link, nume, "Cod. NNNN", pretul de catalog (prezzo-intero) si cel de distribuitor,
   plus disponibilitatea. Le citim de acolo, nu produs cu produs: ~40 de cereri
   in loc de 349.
   ========================================================================= */

/** Numele fara diacritice/entitati/spatii dublate — cheie de potrivire stabila. */
export function normalizeName(name: string): string {
  return decodeEntities(name)
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

export interface SupplierProduct {
  sku: string;
  name: string;
  url: string;
  /** Pretul de catalog (end user). */
  price: number | null;
  distributorPrice: number | null;
  /**
   * true = furnizorul scrie "disponibil", false = scrie ca nu e disponibil,
   * null = nu spune nimic. Pe null NU atingem stocul: exact asa s-au marcat
   * gresit produse ca indisponibile.
   */
  available: boolean | null;
  /** Slug-ul categoriei mysnep in care a fost gasit prima data. */
  category: string;
}

/** Categoriile din meniul de pe prima pagina. */
export async function fetchCategoryUrls(cookies: string): Promise<string[]> {
  const agent = createAgent();
  try {
    const html = await fetchWithTimeout(`${BASE}/`, cookies, agent).then((r) => r.text());
    const raw = html.match(/href="([^"]*-AC\d+\.html)"/g) || [];
    // Link-urile apar si ca "../../x-AC4.html" — pastram doar numele fisierului.
    // Aceeasi categorie apare si sub numele italian (integratori-AC6 = suplimente-AC6);
    // conteaza id-ul, altfel am citi-o de doua ori.
    const byId = new Map<string, string>();
    for (const s of raw) {
      const file = s.slice(6, -1).replace(/^.*\//, "");
      const id = /-AC(\d+)\.html$/.exec(file)![1];
      if (!byId.has(id)) byId.set(id, file);
    }
    return [...byId.values()];
  } finally {
    await agent.close();
  }
}

function headersFor(cookies: string): Record<string, string> {
  return {
    "User-Agent": UA,
    "Accept-Language": "ro-RO,ro;q=0.9,it;q=0.8",
    // mysnep raspunde cu "Keep-Alive: timeout=4, max=150" — o conexiune
    // reutilizata care sta peste 4s intre cereri (posibil in mediul Vercel,
    // nu s-a reprodus local) ramane agatata pe partea clientului cand
    // serverul a inchis-o deja pe tacute. Cerem conexiune noua de fiecare
    // data — mai lent cu o strangere de mana TCP/TLS, dar sigur.
    Connection: "close",
    ...(cookies ? { Cookie: cookies } : {}),
  };
}

// Numele produselor vin cu entitati HTML pentru diacritice (&Icirc;NCALZITOR,
// HYDROPURA&reg;). Fara decodare ar ajunge asa in baza de date si pe site.
const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", quot: '"', apos: "'", reg: "®", copy: "©", trade: "™",
  deg: "°", laquo: "«", raquo: "»", hellip: "…", ndash: "–", mdash: "—",
  Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Aring: "Å",
  agrave: "à", aacute: "á", acirc: "â", atilde: "ã", auml: "ä", aring: "å",
  Egrave: "È", Eacute: "É", Ecirc: "Ê", Euml: "Ë",
  egrave: "è", eacute: "é", ecirc: "ê", euml: "ë",
  Igrave: "Ì", Iacute: "Í", Icirc: "Î", Iuml: "Ï",
  igrave: "ì", iacute: "í", icirc: "î", iuml: "ï",
  Ograve: "Ò", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö",
  ograve: "ò", oacute: "ó", ocirc: "ô", otilde: "õ", ouml: "ö",
  Ugrave: "Ù", Uacute: "Ú", Ucirc: "Û", Uuml: "Ü",
  ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü",
  Ccedil: "Ç", ccedil: "ç", Ntilde: "Ñ", ntilde: "ñ",
  Scedil: "Ş", scedil: "ş", Tcedil: "Ţ", tcedil: "ţ",
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Disponibilitatea, din marcajele explicite ale furnizorului: "Indisponibil" /
 * "Articol epuizat" sau butonul de cumparare. Altfel null = nu stim, nu atingem stocul.
 */
export function readAvailability(fragment: string): boolean | null {
  if (/class="outofstock"|Articol\s+epuizat|articolo\s+esaurito/i.test(fragment)) return false;
  if (/class="addtocart/i.test(fragment)) return true;
  return null;
}

/** Id-ul mysnep din link ("...-A3755.html"): ramane acelasi si cand numele se schimba. */
export function supplierId(url: string | null | undefined): string | null {
  return /-A(\d+)\.html/i.exec(url || "")?.[1] ?? null;
}

/** Produsele dintr-o pagina de listare. */
export function parseListingPage(html: string, category: string): SupplierProduct[] {
  const out: SupplierProduct[] = [];
  // Fiecare card incepe cu <div class="card-prodotto" id="card-prodotto-ID">. Sablonul
  // de cautare din antet are aceeasi clasa, dar nu si id-ul, deci pica singur.
  const cards = html.split(/<div class="card-prodotto"\s+id="card-prodotto-/).slice(1);
  for (const raw of cards) {
    const card = raw.split('<div class="pagination')[0];
    const sku = /class="code"[^>]*>\s*Cod\.?:?\s*([\w-]+)/i.exec(card)?.[1];
    if (!sku) continue;
    const title = /<h4>\s*<a\s+href="([^"]*-A\d+\.html)"[^>]*>([\s\S]*?)<\/a>/i.exec(card);
    if (!title) continue;
    const href = title[1];
    const name = decodeEntities(title[2].replace(/<[^>]+>/g, " "));
    if (!name) continue;

    // "RON 55,90 <small class="card-prodotto-prezzo-intero">RON 64,82</small>":
    // prima e a distribuitorului, a doua cea de catalog. Fara a doua, produsul
    // nu are discount si singura cifra e cea de catalog.
    const priceBlock = /class="price-group"[^>]*>([\s\S]*?)<\/div>/i.exec(card)?.[1] || "";
    const full = firstAmount(/prezzo-intero[^>]*>([\s\S]*?)<\/small>/i.exec(priceBlock)?.[1] || "");
    const shown = firstAmount(priceBlock.split("<small")[0]);
    const price = ronOnly(full || shown);
    const distributorPrice = full ? ronOnly(shown) : null;

    out.push({
      sku,
      name,
      url: href.startsWith("http") ? href : `${BASE}/${href.replace(/^\.*\//, "")}`,
      price,
      distributorPrice,
      available: readAvailability(card),
      category,
    });
  }
  return out;
}

/**
 * Parcurge toate categoriile, cu paginare (?pag=N, 24 produse pe pagina) si
 * intoarce catalogul complet, deduplicat dupa cod. Un produs poate aparea in
 * mai multe categorii — pastram prima aparitie.
 */
const PER_PAGE = 24;

/** Pauza scurta intre cereri: mysnep intoarce pagini trunchiate cand e batut prea des. */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch() simplu n-are timeout implicit — daca mysnep accepta conexiunea si
 * nu mai raspunde nimic, cererea ramane agatata si scanarea nu se mai termina
 * niciodata. Cu semnalul asta, o pagina blocata pica in cel mult `ms`, se
 * reincearca sau ajunge in "esuate".
 */
function fetchWithTimeout(url: string, cookies: string, agent: Agent, ms = 15000) {
  return undiciFetch(url, {
    headers: headersFor(cookies),
    cache: "no-store",
    signal: AbortSignal.timeout(ms),
    dispatcher: agent,
  });
}

/**
 * Timeout "dur", independent de AbortSignal — verificat pe productie ca
 * AbortSignal.timeout() NU e destul: o cerere se putea agata la conectare
 * (din mediul Vercel, nu reprodus local) fara ca semnalul de abort sa o mai
 * opreasca. Promise.race garanteaza ca renuntam dupa `ms`, indiferent ce
 * face fetch-ul pe fir mai departe (cererea agatata ramane sa moara singura).
 */
function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("local-timeout")), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

/** O pagina, cu cateva reincercari. O cerere picata inseamna produse "disparute". */
async function fetchListing(url: string, cookies: string, agent: Agent): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await raceTimeout(fetchWithTimeout(url, cookies, agent), 12000);
      if (r.ok) return await raceTimeout(r.text(), 8000);
    } catch {
      /* reincercam — timeout sau eroare de retea */
    }
    await sleep(400 * (attempt + 1));
  }
  return null;
}

/** Cate pagini are categoria, din caseta de paginare ("1 de 5"). */
function pageCount(html: string): number {
  return Number(/class="pagination--wrap">\s*<input[^>]*\bmax="(\d+)"/i.exec(html)?.[1] || 0);
}

/**
 * Toate produsele unei categorii, paginat. `complete` = au raspuns toate paginile
 * anuntate, iar cele dinaintea ultimei au venit pline.
 */
async function crawlCategory(
  cat: string,
  cookies: string,
  agent: Agent,
  onPage?: (page: number) => void
): Promise<{ items: SupplierProduct[]; complete: boolean; loggedOut: boolean }> {
  // Cheia include numele: la textilele EaseLine toate marimile au acelasi cod
  // ("GENUNCHIERA ... - L" si "- XXL" au amandoua Cod: 4000506), deci dedupe
  // dupa cod ar arunca variantele si ar face categoria sa para incompleta.
  const byKey = new Map<string, SupplierProduct>();
  let complete = true;
  let loggedOut = false;
  let pages = 1;

  for (let page = 1; page <= Math.min(pages, 30); page++) {
    const url = `${BASE}/${cat}${page > 1 ? `?pag=${page}` : ""}`;
    const html = await fetchListing(url, cookies, agent);
    if (html === null) { complete = false; break; }
    onPage?.(page);

    if (page === 1) {
      const n = pageCount(html);
      if (n === 0) complete = false; // pagina trunchiata sau structura schimbata
      pages = Math.max(1, n);
    }
    if (html.includes("header--incaricati")) loggedOut = true;

    const found = parseListingPage(html, cat);
    if (page < pages && found.length < PER_PAGE) complete = false;
    for (const p of found) {
      const key = `${p.sku}::${normalizeName(p.name)}`;
      if (!byKey.has(key)) byKey.set(key, p);
    }
    if (page < pages) await sleep(250);
  }

  return { items: [...byKey.values()], complete, loggedOut };
}

/**
 * `categories` explicit (nu mai citeste singura lista) — un singur apel de
 * functie proceseaza mereu TOATE categoriile date, deci apelantul controleaza
 * cat de mare e "un tur", trimitandu-i doar un subset. Motivul: sub Vercel,
 * dupa in jur de 40 de cereri catre mysnep in aceeasi executie, ceva se
 * blocheaza mereu in acelasi loc (verificat exhaustiv: nu e mysnep, nu e
 * pagina, nu e reteaua — acelasi tur cerut izolat merge instant). Apelantul
 * (POST /api/admin/sync) imparte cele ~32 de categorii in loturi mici, fiecare
 * lot fiind o executie noua de functie, ca sa nu se mai ajunga la prag.
 */
export async function fetchSupplierCatalog(
  cookies: string,
  categories: string[],
  onProgress?: (done: number, total: number, label: string) => void
): Promise<{ products: Map<string, SupplierProduct>; expired: boolean; partial: boolean; failures: string[] }> {
  const products = new Map<string, SupplierProduct>();
  const failures: string[] = [];
  let pagesDone = 0;
  let sawPrice = false;
  let sawLogin = false;
  const agent = createAgent();

  try {
    for (const cat of categories) {
      // mysnep raspunde uneori cu listari trunchiate. Reincercam categoria daca
      // n-au venit toate paginile — altfel produsele necitite ar aparea drept "disparute de la furnizor".
      let best: SupplierProduct[] = [];
      let complete = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        const r = await crawlCategory(cat, cookies, agent, () => {
          pagesDone++;
          onProgress?.(pagesDone, 0, `${cat}`);
        });
        if (r.loggedOut) sawLogin = true;
        complete = r.complete;
        if (r.items.length > best.length) best = r.items;
        if (complete) break;
      }

      if (!complete) {
        failures.push(`${cat}: citita incomplet (${best.length} produse)`);
      }
      for (const p of best) {
        if (p.price != null) sawPrice = true;
        const key = `${p.sku}::${normalizeName(p.name)}`;
        if (!products.has(key)) products.set(key, p);
      }
    }
  } finally {
    await agent.close();
  }

  return { products, expired: sawLogin && !sawPrice, partial: failures.length > 0, failures };
}

/** Cookie-ul de sesiune: intai din setari, apoi din env. */
export function normalizeCookies(raw: string | null | undefined): string {
  return (raw || "").trim().replace(/^Cookie:\s*/i, "");
}

/**
 * Citeste pretul unui produs de pe mysnep. Nu arunca: intoarce mereu un
 * rezultat, ca un produs picat sa nu opreasca toata reactualizarea.
 */
export async function fetchSupplierPrice(
  sourceUrl: string,
  cookies: string,
  signal?: AbortSignal
): Promise<SupplierPriceResult> {
  const url = sourceUrl.startsWith("http") ? sourceUrl : `${BASE}/${sourceUrl.replace(/^\//, "")}`;
  const timeoutSignal = AbortSignal.timeout(15000);
  const agent = createAgent();
  try {
    let res: Awaited<ReturnType<typeof undiciFetch>>;
    try {
      res = await undiciFetch(url, {
        headers: headersFor(cookies),
        cache: "no-store",
        signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
        dispatcher: agent,
      });
    } catch {
      return { ok: false, price: null, currency: "RON", candidates: [], reason: "network" };
    }

    if (!res.ok) {
      return { ok: false, price: null, currency: "RON", candidates: [], reason: "http_error", status: res.status };
    }

    const html = await res.text();
    const parsed = parseProductPrices(html);
    const candidates = extractPriceCandidates(html);

    if (parsed.endUser == null) {
      // Fara sesiune valida pagina nu contine niciun pret, dar contine butonul de
      // login — asa deosebim "cookie expirat" de "produs fara pret".
      const loggedOut = html.includes("header--incaricati");
      return {
        ok: false,
        price: null,
        currency: "RON",
        candidates,
        // Un produs retras raspunde tot cu 200, dar pagina nu mai are fisa produsului.
        reason: loggedOut ? "expired" : productSection(html) ? "not_found" : "gone",
      };
    }

    return {
      ok: true,
      price: parsed.endUser,
      distributorPrice: parsed.distributor,
      available: readAvailability(productSection(html) || ""),
      currency: parsed.currency,
      candidates,
    };
  } finally {
    await agent.close();
  }
}

/* =========================================================================
   PAGINA DE PRODUS — continutul complet
   Tot ce afiseaza mysnep e in HTML-ul livrat (cu sesiune valida), deci se
   citeste cu fetch simplu. Nu e nevoie de Playwright, deci merge si din
   functiile Vercel. Sectiunile (Descriere, Ce este inauntru...) se recunosc dupa
   titlul lor <h4>.
   ========================================================================= */

export interface ProductDetails {
  description: string;
  shortDescription: string;
  ingredients: string;
  usageInfo: string;
  warnings: string;
  certifications: string;
  quantity: string;
  points: number | null;
  datasheetUrl: string;
  imageUrl: string;
  sku: string;
  price: number | null;
  distributorPrice: number | null;
  available: boolean | null;
}

/** Continutul div-ului care incepe la `at`, cu numararea div-urilor imbricate. */
function divAt(html: string, at: number): string {
  const bodyStart = html.indexOf(">", at) + 1;
  let depth = 1;
  const tag = /<\/?div\b[^>]*>/gi;
  tag.lastIndex = bodyStart;
  let m: RegExpExecArray | null;
  while ((m = tag.exec(html))) {
    depth += m[0][1] === "/" ? -1 : 1;
    if (depth === 0) return html.slice(bodyStart, m.index);
  }
  return "";
}

/** Primul div cu clasa data (exacta) din fragment. */
function divByClass(html: string, cls: string): string {
  const at = html.indexOf(`<div class="${cls}"`);
  return at === -1 ? "" : divAt(html, at);
}

/** Sectiunile "Afla mai multe": titlul <h4> + continutul. */
function detailSections(html: string): Array<{ title: string; body: string }> {
  // Comentariile se scot intai: un <div> comentat ar strica numaratoarea.
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  const out: Array<{ title: string; body: string }> = [];
  const re = /<div class="more-details--item[^"]*"[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const item = divAt(clean, m.index);
    const title = decodeEntities((/<h4[^>]*>([\s\S]*?)<\/h4>/i.exec(item)?.[1] || "").replace(/<[^>]+>/g, " "));
    out.push({ title, body: divByClass(item, "more-details--content") });
  }
  return out;
}

/** Pastreaza paragrafele si tabelele, scoate stilurile inline si atributele. */
function cleanHtml(raw: string | null): string {
  if (!raw) return "";
  const out = decodeEntities(
    raw
      // Continutul vine invelit in 2-3 div-uri de layout; pastram doar textul.
      .replace(/<\/?div[^>]*>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      // <p> imbricate in <p>, cum vin de la ei — le aplatizam
      .replace(/<p[^>]*>\s*<p[^>]*>/gi, "<p>")
      .replace(/<\/p>\s*<\/p>/gi, "</p>")
      .replace(/\s(style|class|border|cellpadding|cellspacing|align|width|height)=("[^"]*"|'[^']*')/gi, "")
      .replace(/<p>\s*(&nbsp;|\s)*<\/p>/gi, "")
  );
  return out.replace(/\s+/g, " ").trim();
}

function plainText(raw: string | null): string {
  return decodeEntities((raw || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Prima propozitie intreaga care incape in `max` caractere. */
function firstSentences(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (stop > max * 0.4) return cut.slice(0, stop + 1).trim();
  return cut.replace(/\s+\S*$/, "").trim();
}

export async function fetchProductDetails(
  sourceUrl: string,
  cookies: string
): Promise<{ ok: boolean; details?: ProductDetails; reason?: string }> {
  const url = sourceUrl.startsWith("http") ? sourceUrl : `${BASE}/${sourceUrl.replace(/^\//, "")}`;
  const agent = createAgent();
  let html: string;
  try {
    const res = await fetchWithTimeout(url, cookies, agent);
    if (!res.ok) return { ok: false, reason: `http_${res.status}` };
    html = await res.text();
  } catch {
    return { ok: false, reason: "network" };
  } finally {
    await agent.close();
  }

  const prices = parseProductPrices(html);
  const section = productSection(html);
  if (prices.endUser == null && html.includes("header--incaricati")) return { ok: false, reason: "expired" };
  if (!section) return { ok: false, reason: "produsul nu mai exista la furnizor" };

  const sections = detailSections(html);
  const byTitle = (re: RegExp) => sections.find((s) => re.test(normalizeName(s.title)))?.body || "";
  const about = byTitle(/^(DESCRIERE|DESCRIZIONE|DESCRIPTION)/);
  let shortRaw = "";
  let descRaw = about ? divByClass(about, "more-details--descrizione-text") || about : "";
  if (!about) {
    // Kiturile n-au "Descriere": au un rand de prezentare si cate o sectiune
    // pentru fiecare produs din kit.
    const intro = /<p class="desc"[^>]*>([\s\S]*?)<\/p>/i.exec(section)?.[1]?.trim() || "";
    shortRaw = intro;
    descRaw =
      (intro ? `<p>${intro}</p>` : "") +
      sections.map((s) => `<h3>${s.title}</h3>${divByClass(s.body, "kit-main-description")}`).join("");
  }

  const imgSrc =
    /class="scheda-prodotto--thumb[^>]*?src="([^"]+)"/i.exec(section)?.[1] ||
    /class="product-image"[^>]*?src="([^"]+)"/i.exec(section)?.[1] ||
    "";
  const absolute = (u: string) => (!u || /nofoto/i.test(u) ? "" : new URL(u, `${BASE}/`).toString());

  return {
    ok: true,
    details: {
      description: cleanHtml(descRaw),
      shortDescription: firstSentences(plainText(shortRaw || descRaw), 180),
      ingredients: cleanHtml(byTitle(/INAUNTRU|INGREDIENT|CONTINE|COSA C/)),
      usageInfo: cleanHtml(byTitle(/FOLOSE|UTILIZ|COME SI USA/)),
      warnings: cleanHtml(byTitle(/AVERTI|AVVERTENZE|WARNING/)),
      // Continutul incepe cu titlul "Certifications" — il scoatem.
      certifications: cleanHtml(byTitle(/CERTIFI/)).replace(/^\s*(<b>)?\s*Certifications\s*(<\/b>)?\s*(<br\s*\/?>)?\s*/i, ""),
      quantity: plainText(divByClass(section, "pricerow--weight")),
      points: Number(/([\d.,]+)\s*Puncte Volum/i.exec(section)?.[1]?.replace(",", ".")) || null,
      datasheetUrl: absolute(/class="icodownload"[^>]*?href="([^"]+\.pdf)"/i.exec(section)?.[1] || ""),
      imageUrl: absolute(imgSrc),
      sku: /itemprop="sku"[^>]*>\s*([\w-]+)/i.exec(section)?.[1] || "",
      price: prices.endUser,
      distributorPrice: prices.distributor,
      available: readAvailability(section),
    },
  };
}

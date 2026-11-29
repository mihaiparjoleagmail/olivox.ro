// Reteaua de distribuitori: reguli comune pentru inscriere (public) si admin.

export type DistributorStatus = "pending" | "approved" | "rejected";

export interface Distributor {
  id: number;
  created_at: string;
  name: string;
  phone: string;
  email: string;
  status: DistributorStatus;
  slug: string | null;
  snep_code: string | null;
  sponsor_id: number | null;
  notes: string | null;
  approved_at: string | null;
  consent_at: string | null;
  source: string | null;
  display_name?: string | null;
  whatsapp?: string | null;
  bio?: string | null;
  photo_url?: string | null;
}

/** Subdomenii care nu pot fi magazine de distribuitor. */
const RESERVED = new Set([
  "www", "admin", "api", "mail", "email", "smtp", "ftp", "shop", "magazin", "cos", "blog",
  "olivox", "snep", "app", "static", "cdn", "img", "test", "dev", "staging", "panou", "contact",
]);

/** Transforma un nume in adresa de magazin: „Ana Maria” -> „ana-maria”. */
export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

/** null daca adresa e buna, altfel motivul. */
export function slugProblem(slug: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(slug)) {
    return "Adresa magazinului: 3-30 caractere, doar litere mici, cifre si cratima (nu la capete).";
  }
  if (slug.includes("--")) return "Adresa magazinului nu poate avea doua cratime la rand.";
  if (RESERVED.has(slug)) return `„${slug}” este rezervat.`;
  return null;
}

export const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

/** Telefon romanesc sau international, minim 9 cifre. */
export const isPhone = (s: string) => (s.replace(/\D/g, "").length >= 9) && /^[+\d\s().-]+$/.test(s);

/** Cookie (30 de zile, pe tot .olivox.ro): al carui distribuitor e vizitatorul. */
export const REF_COOKIE = "olx_ref";
/** Cookie-ul de sesiune al panoului de distribuitor (HttpOnly). */
export const SESSION_COOKIE = "olx_dist";

/** „ana.olivox.ro” -> „ana”; olivox.ro, www, localhost, vercel.app -> null. */
export function slugFromHost(host: string): string | null {
  const h = host.split(":")[0].toLowerCase();
  const m = h.match(/^([a-z0-9-]+)\.olivox\.ro$/);
  if (!m || m[1] === "www") return null;
  return slugProblem(m[1]) ? null : m[1];
}

/** Inregistrarea noului distribuitor ca Responsabil pe mySnep (sub codul Olivox). */
export const MYSNEP_REGISTER_URL = "https://www.mysnep.com/ro/400178409";
/** Ghidul distribuitorului (reguli, comenzi, comunicare). */
export const GUIDE_PATH = "/instructiuni-distribuitor";

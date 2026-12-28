// Textele mesajelor de recuperare a cosului abandonat (SMS + informatiile despre produse din
// email). Fara reduceri. Functii pure; trimiterea e in api/cron/abandoned-carts.

import { cleanContentText } from "./html-clean";
import { productDisplayName } from "./product-title";

/**
 * Propozitiile care nu au ce cauta intr-un email comercial (regulile din .claude/CLAUDE.md):
 * afirmatii medicale sau de tip medicament ramase in textele furnizorului, plus preturi si
 * termene de livrare. Propozitia in care apare un astfel de cuvant se scoate cu totul.
 */
const INTERZIS = new RegExp(
  [
    "\\btrat(eaz|ament|ar[ei]|at)", "vindec", "\\bpreven", "\\bprevin", "\\bcurez", "\\bcureaz", "colesterol", "triglicerid",
    "glucoz", "glicemi", "diabet", "\\bslab(i|ir|est|it)", "kilogram", "presiun\\w* arter", "tensiun\\w* arter",
    "cardio", "circulati", "inflam", "\\bdurer", "\\bboal", "\\bboli", "clinic", "cancer", "tumor", "celulit", "acnee", "acneic",
    "bacteri", "micoz", "regener", "memori", "cognitiv", "detoxif", "toxin", "toxic", "antibio", "medicament", "prostat", "botox",
    "adipoz", "greutatii corporale", "senzatiei de foame", "metabolismul\\w* (carbo|gluc|lipid)", "grasim\\w* localizat", "menopauz", "depresi", "anxiet", "imbatran", "lifting",
    "\\bpret", "ieftin", "reducere de", "livrare \\d", "\\blei\\b", "\\bron\\b",
  ].join("|"),
  "i"
);

const faraDiacritice = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const areAfirmatiiInterzise = (text: string) => INTERZIS.test(faraDiacritice(text));

/** Titluri scrise cu majuscule, lipite de text la furnizor („CREMA DE FATA ...”). */
const TITLU = /\b[A-Z]{2,}\s+[A-Z]{4,}\b/;

/** Din usage_info: pastrare, termen de expirare, avertismente (nu spun cum se foloseste) si texte netraduse. */
const NU_E_FOLOSIRE =
  /pastra|indemana|dieta variat|departe de|doza (zilnic\w* )?recomandat|excesiv|expirare|scadent|termenul|ambalaj|sediment|hipersensib|sigiliu|\b(the|with|is|of)\b/i;

/** Propozitii intregi; o bucata fara punct la final e un text taiat si nu se foloseste. */
function propozitii(raw: string | null | undefined): string[] {
  return (cleanContentText(raw).replace(/&amp;/g, "&").match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]+)*[.!?]+(?=\s|$)/g) || []).map((s) => s.trim());
}

function primele(props: string[], max: number): string {
  let out = "";
  for (const p of props) {
    const next = out ? `${out} ${p}` : p;
    if (next.length > max) break;
    out = next;
  }
  return out;
}

export interface RecoveryProduct {
  name: string;
  meta_title?: string | null;
  meta_description?: string | null;
  short_description?: string | null;
  description?: string | null;
  usage_info?: string | null;
  warnings?: string | null;
}

export interface ProductInfo {
  /** Numele scris normal („RealComplex”, nu „REALCOMPLEX”). */
  label: string;
  about: string;
  /** Modul de folosire de pe eticheta. */
  usage: string;
  supplement: boolean;
}

export function productInfo(p: RecoveryProduct): ProductInfo {
  const bune = (raw: string | null | undefined) => propozitii(raw).filter((s) => !areAfirmatiiInterzise(s) && !TITLU.test(faraDiacritice(s)));
  // Descrierile meta scrise de mana sunt fara diacritice; cele cu diacritice sunt textul
  // furnizorului taiat automat, asa ca acolo folosim originalul (short_description).
  const meta = cleanContentText(p.meta_description);
  const scrisaDeMana = !!meta && meta === faraDiacritice(meta) && !/produs Snep din gama/i.test(meta);
  const about = (scrisaDeMana && primele(bune(meta), 240)) || primele(bune(p.short_description), 240);

  // La seturi, instructiunile au titlu pentru fiecare produs: pe bucati ar induce in eroare.
  const set = TITLU.test(faraDiacritice(cleanContentText(p.usage_info)));
  const usage = set ? "" : primele(
    bune(p.usage_info).filter((s) => !NU_E_FOLOSIRE.test(faraDiacritice(s))),
    220
  );
  const tot = faraDiacritice([p.short_description, p.description, p.usage_info, p.warnings].map(cleanContentText).join(" "));
  return { label: productDisplayName((p.meta_title || "").replace(/\s*\|\s*olivox\.ro.*$/i, "").replace(/\s+—\s.*$/, ""), p.name), about, usage, supplement: /supliment\w* aliment/i.test(tot) };
}

/** Prenumele, doar daca arata a nume: vine din formular si ajunge in subiectul emailului. */
export function prenumeSigur(name: string | null | undefined): string {
  const p = (name || "").trim().split(/\s+/)[0] || "";
  return /^\p{L}[\p{L}'-]{1,19}$/u.test(p) ? p.charAt(0).toLocaleUpperCase("ro-RO") + p.slice(1).toLocaleLowerCase("ro-RO") : "";
}

/** Un SMS standard; peste atat se taxeaza doua. */
export const SMS_MAX = 160;

function scurt(label: string, max: number): string {
  if (label.length <= max) return label;
  const cut = label.slice(0, max + 1);
  return cut.slice(0, Math.max(0, cut.lastIndexOf(" "))).replace(/[\s,\-–—+&]+$/, "");
}

/** SMS-ul de recuperare, mereu fara diacritice si, cat permite linkul, intr-un singur mesaj. */
export function smsRecuperare(d: { labels: string[]; link: string; distributor?: string }): string {
  const cine = prenumeSigur(d.distributor) || (d.distributor ? "Distribuitorul tau" : "Mirela");
  const inceput = `${cine} de la Olivox: ti-am pastrat cosul`;
  const rest = d.labels.length > 1 ? ` si inca ${d.labels.length - 1}` : "";
  const curat = faraDiacritice(d.labels[0] || "").replace(/[^\x20-\x7e]/g, "").trim();
  for (const final of [`. Nu platesti nimic acum. Il vezi aici: ${d.link}`, `. Il vezi aici: ${d.link}`]) {
    const loc = SMS_MAX - inceput.length - final.length - " cu ".length - rest.length;
    const nume = loc > 0 ? scurt(curat, loc) : "";
    if (nume.length >= Math.min(curat.length, 8) && nume) return `${faraDiacritice(inceput)} cu ${nume}${rest}${final}`;
  }
  return `${faraDiacritice(inceput)}. Il vezi aici: ${d.link}`;
}

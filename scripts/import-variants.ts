/**
 * Importa variantele (arome, parfumuri...) si le leaga in grupuri (vezi src/lib/variants.ts).
 *
 *   npx esbuild scripts/import-variants.ts --bundle --platform=node --format=cjs \
 *     --packages=external --tsconfig=tsconfig.json --outfile=scripts/_iv.cjs
 *   node --env-file=.env.local scripts/_iv.cjs [plus-1000 ...] [--write]
 *
 * Fara --write doar arata ce ar face. Se poate relua: ce exista deja nu se dubleaza.
 * Fiecare varianta intra intai ascunsa (indisponibila) si devine vizibila abia dupa
 * ce are textele, grupul si stocul corecte.
 */
import { importProduct } from "../src/lib/product-import";
import { fetchProductDetails } from "../src/lib/mysnep";
import { supabaseAdmin as db } from "../src/lib/supabase-admin";
import { areAfirmatiiInterzise } from "../src/lib/cart-recovery-content";
import { cleanContentHtml } from "../src/lib/html-clean";

const plain = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const ascii = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const clip = (s: string, max: number) => (s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, "").replace(/[\s,;:.]+$/, "") + ".");

/** In plus fata de filtrul comun: explicatii de tip medicament din textele cosmeticelor. */
const risky = (x: string) => areAfirmatiiInterzise(x) || /lipidic|grasimi|catabolic|dezintoxic|retenti/i.test(ascii(x));

/**
 * Descrierea fara afirmatii medicale (regulile din .claude/CLAUDE.md). Un text curat
 * ramane neatins. Altfel se rescrie in paragrafe simple: propozitiile interzise se scot,
 * iar din listele "Maslin: a; b; c" se scot doar beneficiile interzise.
 */
function withoutClaims(html: string): string {
  if (!risky(plain(html || ""))) return html;
  const out: string[] = [];
  for (const raw of html.split(/<\/?(?:p|li|ul|ol|h\d|div|table|tr)[^>]*>|<br\s*\/?>|•/i)) {
    const kept = plain(raw).split(/(?<=[.!?])\s+/).map((x) => {
      if (!risky(x)) return x;
      const m = /^([^:;]{2,60}):\s*(.+)$/.exec(x);
      if (!m || risky(m[1])) return "";
      const parts = m[2].replace(/\.$/, "").split(/\s*;\s*/).filter((c) => c && !risky(c));
      return parts.length ? `${m[1].trim()}: ${parts.join("; ")}.` : "";
    }).filter(Boolean).join(" ");
    if (/\p{L}{3}/u.test(kept) && !/^(sanatate|normal|memoria si)$/i.test(ascii(kept))) out.push(`<p>${kept}</p>`);
  }
  return out.join("\n");
}

interface Texts { meta_title: string; meta_description: string; short_description?: string }
interface Family {
  key: string; main: string; axis: string; category: string; quantity: string;
  /** id mysnep -> [nume in catalog, eticheta din selector, cantitatea proprie] */
  items: Array<[string, string, string, string?]>;
  /** Pachete ale aceluiasi produs: textele se iau de la produsul principal, deja corectate. */
  copy?: boolean;
  texts: (name: string, label: string, description: string) => Texts;
}

/** Aromele Plus, in ordinea din selector; id-urile difera pe ambalaj. */
const AROME: Array<[string, string]> = [
  ["PLUS VANILIE", "Vanilie"],
  ["PLUS CAPPUCCINO", "Cappuccino"],
  ["PLUS CREMĂ ȘI BISCUIȚI", "Cremă și biscuiți"],
  ["PLUS FRUCTUL PASIUNII", "Fructul pasiunii"],
  ["PLUS GOJI ȘI ACAI", "Goji și acai"],
  ["PLUS VEGAN CACAO", "Cacao (vegan)"],
  ["PLUS VEGAN COCOS", "Cocos (vegan)"],
  ["PLUS VEGAN ANANAS", "Ananas (vegan)"],
  ["PLUS VEGAN CARAMEL SĂRAT", "Caramel sărat (vegan)"],
  ["PLUS-Z VANILIE", "Vanilie, fără adaos de zahăr"],
  ["PLUS-Z VEGAN CACAO", "Cacao (vegan), fără adaos de zahăr"],
  ["PLUS-Z VEGAN COCOS", "Cocos (vegan), fără adaos de zahăr"],
  ["PLUS VEGAN CIUPERCI SĂRATE", "Ciuperci, sărat (vegan)"],
  ["PLUS VEGAN SUPĂ MIX", "Supă mix, sărat (vegan)"],
];

function plusFamily(key: string, main: string, quantity: string, suffix: string, ids: Array<string | null>): Family {
  return {
    key, main, quantity, axis: "Aromă", category: "controlul-greutatii",
    items: ids.flatMap((id, i) => (id ? [[id, AROME[i][0] + suffix, AROME[i][1]] as [string, string, string]] : [])),
    texts: (name, label) => {
      const short = name.replace(suffix, "").toLocaleLowerCase("ro-RO").replace(/(^|[\s-])\p{L}/gu, (c) => c.toLocaleUpperCase("ro-RO")).replace(" Și ", " și ");
      return {
        meta_title: ascii(`${short} ${quantity} Snep`),
        meta_description: ascii(`${short} Snep, ${quantity}: inlocuitor de masa, aroma ${label.toLocaleLowerCase("ro-RO")}. Vezi compozitia, modul de preparare, avertismentele si pretul.`),
        short_description: `${short}, ${quantity}. Înlocuitor de masă Snep, aromă: ${label.toLocaleLowerCase("ro-RO")}.`,
      };
    },
  };
}

const perfumeTexts: Family["texts"] = (name, label, description) => {
  const nr = name.slice(0, 3);
  const notes = plain(description).replace(/^Inspirat[^.]*\.\s*/, "");
  return {
    meta_title: ascii(`Parfum Snep ${nr}, inspirat de ${label.slice(6)}`),
    meta_description: clip(ascii(`Parfum Snep ${nr}, 50 ml, inspirat de ${label.slice(6)}. ${notes}`), 158),
    short_description: `Parfum Snep, 50 ml. ${notes}`,
  };
};
const perfumes = (key: string, main: string, list: Array<[string, string, string]>): Family => ({
  key, main, axis: "Parfum", category: "parfumuri-inspirate", quantity: "50 ml",
  items: list.map(([id, nr, brand]) => [id, `${nr} - INSPIRAT DE NOTELE LUI ${brand.toLocaleUpperCase("ro-RO")}`, `${nr} · ${brand}`]),
  texts: perfumeTexts,
});

/** "MATT LIP N.2 - DARK PINK" -> "Matt Lip N.2 - Dark Pink" */
const nice = (s: string) => s.toLocaleLowerCase("ro-RO")
  .replace(/(^|[\s\-(/])(\p{L})/gu, (_, a, c) => a + c.toLocaleUpperCase("ro-RO"))
  .replace(/ (Și|De|Cu|Pentru|La|Din|Ml|Dei|Al) /g, (m) => m.toLocaleLowerCase("ro-RO")).replace(/(\d) ?(Ml|L)\b/g, (_, n, u) => `${n} ${u === "Ml" ? "ml" : "L"}`);

type Item = [string, string, string, string?];
const simple = (key: string, axis: string, items: Item[], copy = false): Family => ({
  key, main: items[0][0], axis, category: "", quantity: "", items, copy,
  texts: (name, label) => ({
    meta_title: ascii(`${nice(name)} Snep`),
    meta_description: clip(ascii(`${nice(name)}, produs original Snep. ${axis}: ${label}. Vezi toate variantele disponibile, detaliile complete si pretul actualizat.`), 158),
    ...(copy ? {} : { short_description: `${nice(name)}, produs Snep. ${axis}: ${label}.` }),
  }),
});
const sizes = (key: string, name: string, list: Array<[string, string]>) =>
  simple(key, "Mărime", list.map(([id, m]) => [id, `${name} ${m}`, m] as Item));
const packs = (key: string, name: string, list: Array<[string, string, string, string]>) =>
  simple(key, "Pachet", list.map(([id, suffix, label, q]) => [id, name + suffix, label, q] as Item), true);

const FAMILIES: Family[] = [
  simple("batoane", "Aromă", [
    ["1303", "BATOANE CU GUST DE ALUNE ȘI CIOCOLATĂ", "Alune și ciocolată"],
    ["1304", "BATOANE CU GUST DE COCOS ȘI CIOCOLATĂ", "Cocos și ciocolată"],
    ["2631", "BATOANE CU GUST DE BANANE", "Banane și ciocolată"],
    ["2632", "BATOANE CU GUST DE CREMĂ ȘI BISCUIȚI", "Cremă și biscuiți"],
    ["1306", "BATOANE CU GUST DE ALUNE ȘI CIOCOLATĂ - PACHET X3", "Alune și ciocolată · pachet x3", "3 cutii x 10 batoane de 50 g"],
    ["1305", "BATOANE CU GUST DE COCOS ȘI CIOCOLATĂ - PACHET X3", "Cocos și ciocolată · pachet x3", "3 cutii x 10 batoane de 50 g"],
    ["2630", "BATOANE CU GUST DE BANANE ȘI CIOCOLATĂ - PACHET X3", "Banane și ciocolată · pachet x3", "3 cutii x 10 batoane de 50 g"],
    ["2633", "BATOANE CU GUST DE CREMĂ ȘI BISCUIȚI - PACHET X3", "Cremă și biscuiți · pachet x3", "3 cutii x 10 batoane de 50 g"],
  ]),
  simple("the", "Aromă", [["4986", "THÈ PEACH", "Piersică"], ["4283", "THÈ LEMON", "Lămâie", "120 g"], ["3849", "THÈ MIX", "Mix", "120 g"]]),
  simple("the-plicuri", "Aromă", [["4266", "THÈ MIX - PLICURI", "Mix", "30 plicuri x 4 g"], ["4282", "THÈ LEMON - PLICURI", "Lămâie", "30 plicuri x 4 g"]]),
  simple("kit-ese", "Cafea", [["2392", "KIT PROMO: ESE 44 POD CAFEA CU OLEUROPEINĂ", "Cu oleuropeină"], ["2393", "KIT PROMO: ESE 44 POD CAFEA CU GANODERMA", "Cu ganoderma"]]),
  simple("aparat-2espresso", "Cafea", [["483", "PROMOȚIE APARAT 2ESPRESSO + CAFEA CU GANODERMA", "Cu ganoderma"], ["2686", "PROMOȚIE APARAT 2ESPRESSO + CAFEA CU OLEUROPEINĂ (COMPATIBILE CU NESPRESSO)", "Cu oleuropeină"]]),
  simple("weekly-kit", "Aromă", [["485", "WEEKLY KIT CACAO", "Cacao"], ["1621", "KIT SĂPTĂMÂNAL DE COCOS", "Cocos"]]),

  packs("olivox-capsule", "OLIVOX", [["1111", " 60 CAPSULE", "1 cutie (60 capsule)", "60 capsule"], ["1206", " 60 CAPSULE X2", "2 cutii", "2 x 60 capsule"], ["1204", " 60 CAPSULE X6", "6 cutii", "6 x 60 capsule"]]),
  packs("olivox-lichid", "OLIVOX", [["1110", " 6 STICLE DE 1 LITRU", "6 sticle", "6 x 1000 ml"], ["1109", " 2 STICLE DE 1 LITRU", "2 sticle", "2 x 1000 ml"]]),
  packs("olivox-40", "OLIVOX 40", [["1296", " 2 STICLE DE 1 LITRU", "2 sticle", "2 x 1000 ml"], ["1297", " 6 STICLE DE 1 LITRU", "6 sticle", "6 x 1000 ml"]]),
  packs("reishi", "REISHI", [["417", " 90 CAPSULE", "90 capsule", ""], ["418", " 200 CAPSULE", "200 capsule", ""]]),
  packs("oliver", "OLÌVER", [["2377", "", "1 sticlă", "500 ml"], ["2385", " - PACHET X2", "2 sticle", "2 x 500 ml"]]),
  packs("olivessel", "OLIVESSEL PRO", [["3400", "", "1 sticlă", "500 ml"], ["3401", " - PACHET X2", "2 sticle", "2 x 500 ml"]]),
  packs("oliprox", "OLIPROX", [["2378", "", "1 sticlă", "500 ml"], ["2386", " - PACHET X2", "2 sticle", "2 x 500 ml"]]),
  packs("extra-d", "EXTRA-D", [["1265", "", "1 cutie", "60 capsule"], ["1266", " - PACHET X3", "3 cutii", "3 x 60 capsule"]]),
  packs("vitamina-c", "VITAMINA C", [["932", "", "1 cutie", "90 comprimate"], ["1262", " - PACHET X3", "3 cutii", "3 x 90 comprimate"]]),
  packs("xfetta", "XFETTA", [["3036", "", "1 cutie", "60 capsule"], ["3038", " - PACHET X3", "3 cutii", "3 x 60 capsule"]]),
  packs("ecdefense", "ECDEFENSE", [["933", "", "1 cutie", "90 capsule"], ["1264", " - PACHET X3", "3 cutii", "3 x 90 capsule"]]),
  packs("aloe-100", "ALOE 100 BIO", [["1153", "", "1 sticlă", "1000 ml"], ["1783", " - PACHET X2", "2 sticle", "2 x 1000 ml"]]),
  packs("gel-reducator", "GEL DE DUȘ REDUCĂTOR", [["500", " 250 ML", "250 ml", "250 ml"], ["501", " 500 ML", "500 ml", "500 ml"]]),

  simple("betisoare", "Cantitate", [["682", "BEȚISOARE DIN BAMBUS - ODORIZANT CAMERĂ 250ml", "250 ml"], ["695", "BEȚISOARE DIN BAMBUS - ODORIZANT CAMERĂ 500ml", "500 ml", "500 ml"], ["696", "BEȚISOARE DIN BAMBUS - ODORIZANT CAMERĂ 1L", "1 L", "1 L"]]),
  packs("fiesole", "FIESOLE", [["3682", " 500ml", "500 ml", "500 ml"], ["3683", " 3 Lt", "3 litri", "3 litri"], ["3685", " - REZERVĂ 500ml", "Rezervă 500 ml", "500 ml"]]),
  packs("colline-senesi", "COLLINE SENESI", [["3687", " 500ml", "500 ml", "500 ml"], ["3688", " 3 Lt", "3 litri", "3 litri"]]),
  packs("estate-al-forte", "ESTATE AL FORTE", [["3708", " 500ml", "500 ml", "500 ml"], ["3709", " 3 Lt", "3 litri", "3 litri"]]),
  packs("prato-fiorito", "PRATO FIORITO", [["3692", " 500ml", "500 ml", "500 ml"], ["3693", " 3 Lt", "3 litri", "3 litri"], ["3695", " - REZERVĂ 500ml", "Rezervă 500 ml", "500 ml"]]),
  packs("limonaia", "LIMONAIA DEI MEDICI", [["3705", " 3 Lt", "3 litri", "3 litri"], ["3707", " - REZERVĂ 500ml", "Rezervă 500 ml", "500 ml"]]),

  simple("cover-5k", "Nuanță", [["1574", "COVER 5K N.1", "N.1", "8 ml"], ["1575", "COVER 5K N.2", "N.2", "8 ml"], ["1576", "COVER 5K N.3", "N.3", "8 ml"]]),
  simple("eye-pencil", "Nuanță", [["1409", "EYE PENCIL - N.07 - Raisin Brown", "07 · Raisin Brown"], ["999", "EYE PENCIL - N.09 - Deep Peach", "09 · Deep Peach"], ["592", "EYE PENCIL - N.10 - Dark Charcoal", "10 · Dark Charcoal"]]),
  simple("lip-pencil", "Nuanță", [["585", "LIP PENCIL N.01 - Garnet", "01 · Garnet"], ["586", "LIP PENCIL N.03 - Deep Coffee", "03 · Deep Coffee"], ["587", "LIP PENCIL N.04 - Firebrick", "04 · Firebrick"], ["588", "EYE & LIP PENCIL N.05 - Brandy", "05 · Brandy (ochi și buze)"], ["589", "LIP PENCIL N.06 - Crepe Pink", "06 · Crepe Pink"], ["590", "LIP PENCIL N.07 - Antique Ruby", "07 · Antique Ruby"]]),
  simple("lip-fixer", "Nuanță", [["1412", "LIP FIXER GLOSS - TRANSPARENT", "Transparent", "8 ml"], ["1414", "LIP FIXER GLOSS - CHERRY", "Cherry", "8 ml"]]),
  simple("hd-shadow", "Nuanță", [["574", "HD SHADOW N.1 - Timberwolf", "1 · Timberwolf", "5 g"], ["576", "HD SHADOW N.2 - Dark Vanilla", "2 · Dark Vanilla", "5 g"], ["578", "HD SHADOW N.4 - Baby Pink", "4 · Baby Pink", "5 g"], ["580", "HD SHADOW N.6 - Rose Taupe", "6 · Rose Taupe", "5 g"]]),
  simple("pearl-shadow", "Nuanță", [["533", "PEARL SHADOW N.1 - Blast-Off Bronze", "1 · Blast-Off Bronze", "5 g"], ["534", "PEARL SHADOW N.2 - Light Coral", "2 · Light Coral", "5 g"], ["537", "PEARL SHADOW N.5 - Khaki", "5 · Khaki", "5 g"], ["538", "PEARL SHADOW N.6 - Granite Gray", "6 · Granite Gray", "5 g"]]),
  simple("matt-shadow", "Nuanță", [["541", "MATT SHADOW N.2 - Umber", "2 · Umber", "5 g"], ["542", "MATT SHADOW N.3 - Tuscany", "3 · Tuscany", "5 g"]]),
  simple("matt-lip", "Nuanță", [["546", "MATT LIP N.1 - Electric Brown", "1 · Electric Brown", "5 g"], ["547", "MATT LIP N.2 - Middle Red Purple", "2 · Middle Red Purple", "5 g"], ["554", "MATT LIP N.3 - Dark Pink", "3 · Dark Pink", "5 g"], ["561", "MATT LIP N.7 - Crimson Glory", "7 · Crimson Glory", "5 g"]]),
  simple("extreme-lip", "Nuanță", [["562", "EXTREME LIP WATERPROOF N.1 - Shiny Pink", "1 · Shiny Pink", "8 ml"], ["564", "EXTREME LIP WATERPROOF N.2 - Fucsia", "2 · Fucsia", "8 ml"], ["566", "EXTREME LIP WATERPROOF N.3 - Middle Red Purple", "3 · Middle Red Purple", "8 ml"], ["567", "EXTREME LIP WATERPROOF N.4 - Maximum Red", "4 · Maximum Red", "8 ml"], ["568", "EXTREME LIP WATERPROOF N.5 - Copper Red", "5 · Copper Red", "8 ml"], ["569", "EXTREME LIP WATERPROOF N.6 - Cardinal", "6 · Cardinal", "8 ml"]]),
  simple("pro-dual", "Nuanță", [["527", "PRO-DUAL FOUNDATION N.1 - Desert Sand", "1 · Desert Sand", "9 g"], ["528", "PRO-DUAL FOUNDATION N.2 - Pale Chestnut", "2 · Pale Chestnut", "9 g"], ["529", "PRO-DUAL FOUNDATION N.3 - Dark Vanilla", "3 · Dark Vanilla", "9 g"]]),
  simple("fluid-hd", "Nuanță", [["596", "FLUID HD N.1 - Light Taupe", "1 · Light Taupe", "30 ml"], ["598", "FLUID HD N.2 - Dark Deer", "2 · Dark Deer", "30 ml"]]),

  sizes("tricou-b-negru", "TRICOU SNEP - BĂRBAȚI - NEGRU", [["1748", "S"], ["1749", "M"], ["1750", "L"], ["1751", "XL"], ["1752", "XXL"]]),
  sizes("tricou-b-rosu", "TRICOU SNEP - BĂRBAȚI - ROȘU", [["1753", "S"], ["1754", "M"], ["1755", "L"], ["1756", "XL"], ["1757", "XXL"]]),
  sizes("tricou-b-alb", "TRICOU SNEP - BĂRBAȚI - ALB", [["5072", "S"], ["5073", "M"], ["5074", "L"], ["5075", "XL"], ["5076", "XXL"]]),
  sizes("tricou-f-negru", "TRICOU SNEP - FEMEI - NEGRU", [["1758", "S"], ["1759", "M"], ["1760", "L"], ["1761", "XL"], ["1762", "XXL"]]),
  sizes("tricou-f-rosu", "TRICOU SNEP - FEMEI - ROȘU", [["1763", "S"], ["1764", "M"], ["1765", "L"], ["1766", "XL"], ["1767", "XXL"]]),
  sizes("tricou-f-alb", "TRICOU SNEP - FEMEI - ALB", [["5077", "S"], ["5078", "M"], ["5079", "L"], ["5080", "XL"], ["5081", "XXL"]]),
  sizes("slimfit-f", "TRICOU SNEP SLIM FIT - FEMEI", [["2693", "S"], ["2694", "M"], ["2695", "L"], ["2696", "XL"], ["2697", "XXL"]]),
  sizes("slimfit-b", "TRICOU SNEP SLIM FIT - BĂRBAȚI", [["2698", "S"], ["2699", "M"], ["2700", "L"], ["2701", "XL"], ["2702", "XXL"]]),
  sizes("hanorac", "HANORAC - ROȘU", [["5432", "S"], ["5433", "M"], ["5434", "L"], ["5435", "XXL"]]),
  sizes("bluza-trening", "BLUZĂ DE TRENING - ALBĂ", [["5437", "S"], ["5438", "M"]]),
  sizes("bluza-copii", "BLUZĂ DE TRENING - ALBĂ - COPII", [["5439", "7-8"], ["5440", "11-12"], ["5441", "13-14"]]),
  // Deja in catalog ca produse separate: aici doar se leaga.
  sizes("easeline-tricou-b", "TRICOU BĂRBAȚI EASELINE -", [["4897", "M"], ["4899", "L"], ["4901", "XL"]]),
  sizes("easeline-leggings", "LEGGINGS EASELINE -", [["4880", "XS"], ["4888", "XL"]]),
  sizes("easeline-pants-b", "PANTS EASELINE BĂRBAT", [["4870", "M"], ["4872", "L"]]),
  sizes("easeline-pants-f", "PANTS EASELINE FEMEIE -", [["4874", "S"], ["4876", "M"]]),
  sizes("easeline-gat", "ÎNCĂLZITOR DE GÂT EaseLine -", [["4854", "M"], ["4856", "L"]]),
  plusFamily("plus-1000", "3363", "1000 g", " 1000g",
    ["3382", "3363", "2645", "3364", "3477", "3371", "3483", "3482", "5382", "3439", "3404", "3489", "3736", "3877"]),
  plusFamily("plus-520", "2755", "520 g", " 520g",
    ["2756", "2757", "2763", "2759", "2758", "2755", "2761", "2760", null, "2765", "2764", "2766", "2767", "2768"]),
  plusFamily("plus-plicuri", "1129", "30 plicuri x 13 g", " - 30 PLICURI",
    ["1140", "1141", "1142", "1147", "1146", "1129", "1143", "1145"]),
  perfumes("parfumuri-100", "818", [
    ["818", "101", "Aventus"], ["819", "102", "Invictus"], ["820", "103", "One Million"], ["822", "105", "Sauvage"],
    ["823", "106", "D&G"], ["826", "109", "Roma"], ["827", "110", "Stronger With You"], ["828", "111", "Bulgari Blu"],
    ["829", "112", "Fahrenheit"], ["831", "114", "Costume National"], ["832", "115", "Black Afgano"],
    ["833", "116", "Acqua di Giò"], ["835", "118", "Bleu de Chanel"], ["2813", "119", "Intense Cafè"],
    ["4337", "120", "Tobacco Vanille"], ["4338", "121", "Megamare"],
  ]),
  perfumes("parfumuri-200", "844", [
    ["844", "201", "Alien"], ["845", "202", "Angel"], ["846", "203", "Hypnotic Poison"], ["847", "204", "J'adore"],
    ["848", "205", "Black Opium"], ["849", "206", "Lady Million"], ["850", "207", "Olympea"], ["851", "208", "La Vie Est Belle"],
    ["854", "211", "Coco Mademoiselle"], ["855", "212", "Bamboo"], ["856", "213", "Sì"], ["838", "216", "Narciso White"],
    ["841", "219", "The One"], ["842", "220", "Chance Tendre"], ["836", "221", "Narciso For Her"], ["837", "222", "Gucci Guilty"],
    ["1123", "223", "Chloè"], ["1124", "224", "Acqua di Gioia"], ["2723", "225", "Dark Vanilla"], ["2814", "226", "Good Girl"],
    ["4339", "227", "My Way"], ["4340", "228", "Libre"], ["4341", "229", "Paradoxe"],
  ]),
];

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  // --retext=<id>: rescrie doar descrierea la produsele create de la id-ul acela incolo.
  const retext = Number(args.find((a) => a.startsWith("--retext="))?.slice(9)) || Infinity;
  const keys = args.filter((a) => !a.startsWith("--"));
  const { data: s } = await db.from("settings").select("value").eq("key", "mysnep").single();
  const cookies = (typeof s!.value === "string" ? JSON.parse(s!.value) : s!.value).cookies as string;

  const todo = FAMILIES.filter((f) => !keys.length || keys.includes(f.key));
  const run = async (fam: Family) => {
    const { data: lead } = await db.from("products")
      .select("category_slugs, description, short_description, ingredients, usage_info, warnings").eq("source_id", `A${fam.main}`).maybeSingle();
    if (!lead) { console.log(`\n=== ${fam.key}: !! produsul principal A${fam.main} nu e in catalog`); return; }
    const category = fam.category || lead.category_slugs?.[0] || "";
    let next = 0;
    const log: string[] = [];
    const work = async () => {
      while (next < fam.items.length) {
        const sort = next++;
        const [id, name, label, ownQuantity] = fam.items[sort];
        const url = `https://www.mysnep.com/${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-A${id}.html`;
        const variants = [{ group: `A${fam.main}`, axis: fam.axis, label, sort: sort + 1 }];
        const { data: have } = await db.from("products").select("id, quantity").eq("source_id", `A${id}`).maybeSingle();

        const got = await fetchProductDetails(url, cookies);
        if (!got.ok || !got.details) { log.push(`!! A${id} ${name}: ${got.reason}`); continue; }
        const d = got.details;
        const texts = fam.texts(name, label, d.description);
        const quantity = ownQuantity || fam.quantity || d.quantity;
        const claim = !fam.copy && risky(plain(d.description));
        const description = withoutClaims(cleanContentHtml((fam.copy && lead.description) || d.description)) || `<p>${nice(name)}, produs Snep.</p>`;
        const line = `A${id} ${d.sku} ${name} | ${label} | ${d.price} | ${d.available ? "stoc" : "EPUIZAT"}${claim ? " | fara propozitiile cu afirmatii medicale" : ""}`;
        if (!write) { log.push(`${have ? `exista #${have.id}` : "nou"}  ${line}\n      ${texts.meta_title}\n      ${texts.meta_description}\n      ${texts.short_description || ""} [${quantity}]`); continue; }

        // Produsele existente isi pastreaza numele, linkul si textele: doar intra in grup.
        if (have && have.id >= retext) {
          const { error } = await db.from("products").update({ description }).eq("id", have.id);
          log.push(`text #${have.id} ${name} ${error?.message || ""}`);
          continue;
        }
        if (have) {
          const { error } = await db.from("products").update({ variants, ...(have.quantity || !quantity ? {} : { quantity }) }).eq("id", have.id);
          log.push(`legat #${have.id} ${line} ${error?.message || ""}`);
          continue;
        }
        const r = await importProduct({ sku: d.sku, name, url, price: d.price, category, available: false }, cookies);
        if (!r.ok || !r.productId) { log.push(`!! ${line}: ${r.error}`); continue; }
        const { error } = await db.from("products").update({
          variants, quantity: quantity || null, ...texts,
          ...(fam.copy ? {
            ingredients: lead.ingredients, usage_info: lead.usage_info, warnings: lead.warnings,
            short_description: areAfirmatiiInterzise(lead.short_description || "")
              ? `${nice(name)}, produs Snep. ${fam.axis}: ${label}.`
              : `${fam.axis}: ${label}. ${lead.short_description || ""}`.trim(),
          } : {}),
          description,
          ...(!fam.copy && (plain(d.ingredients) === quantity || plain(d.ingredients) === d.quantity) ? { ingredients: null } : {}),
          stock_status: d.available ? "in_stock" : "out_of_stock",
        }).eq("id", r.productId);
        log.push(`creat #${r.productId} ${line} ${r.warnings.join("; ")} ${error?.message || ""}`);
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    console.log(`\n=== ${fam.key} (${fam.items.length})\n${log.sort().join("\n")}`);
  };
  for (const fam of todo) await run(fam);
}
main();

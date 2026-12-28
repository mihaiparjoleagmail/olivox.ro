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

const plain = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const ascii = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const clip = (s: string, max: number) => (s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, "").replace(/[\s,;:.]+$/, "") + ".");

interface Texts { meta_title: string; meta_description: string; short_description: string }
interface Family {
  key: string; main: string; axis: string; category: string; quantity: string;
  /** id mysnep -> [nume in catalog, eticheta din selector] */
  items: Array<[string, string, string]>;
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

const FAMILIES: Family[] = [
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
  const keys = args.filter((a) => !a.startsWith("--"));
  const { data: s } = await db.from("settings").select("value").eq("key", "mysnep").single();
  const cookies = (typeof s!.value === "string" ? JSON.parse(s!.value) : s!.value).cookies as string;

  for (const fam of FAMILIES.filter((f) => !keys.length || keys.includes(f.key))) {
    let next = 0;
    const log: string[] = [];
    const work = async () => {
      while (next < fam.items.length) {
        const sort = next++;
        const [id, name, label] = fam.items[sort];
        const url = `https://www.mysnep.com/${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-A${id}.html`;
        const variants = [{ group: `A${fam.main}`, axis: fam.axis, label, sort: sort + 1 }];
        const { data: have } = await db.from("products").select("id, quantity").eq("source_id", `A${id}`).maybeSingle();

        const got = await fetchProductDetails(url, cookies);
        if (!got.ok || !got.details) { log.push(`!! A${id} ${name}: ${got.reason}`); continue; }
        const d = got.details;
        const texts = fam.texts(name, label, d.description);
        const claim = areAfirmatiiInterzise(plain(d.description));
        const line = `A${id} ${d.sku} ${name} | ${label} | ${d.price} | ${d.available ? "stoc" : "EPUIZAT"}${claim ? " | !! afirmatie medicala" : ""}`;
        if (!write) { log.push(`${have ? `exista #${have.id}` : "nou"}  ${line}\n      ${texts.meta_title}\n      ${texts.meta_description}\n      ${texts.short_description}`); continue; }

        // Produsele existente isi pastreaza numele, linkul si textele: doar intra in grup.
        if (have) {
          const { error } = await db.from("products").update({ variants, ...(have.quantity ? {} : { quantity: fam.quantity }) }).eq("id", have.id);
          log.push(`legat #${have.id} ${line} ${error?.message || ""}`);
          continue;
        }
        const r = await importProduct({ sku: d.sku, name, url, price: d.price, category: fam.category, available: false }, cookies);
        if (!r.ok || !r.productId) { log.push(`!! ${line}: ${r.error}`); continue; }
        const { error } = await db.from("products").update({
          variants, quantity: fam.quantity, ...texts,
          ...(plain(d.ingredients) === fam.quantity ? { ingredients: null } : {}),
          stock_status: d.available ? "in_stock" : "out_of_stock",
        }).eq("id", r.productId);
        log.push(`creat #${r.productId} ${line} ${r.warnings.join("; ")} ${error?.message || ""}`);
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    console.log(`\n=== ${fam.key} (${fam.items.length})\n${log.sort().join("\n")}`);
  }
}
main();

/**
 * Adresa comenzii sta in coloane separate: `county` (judet), `localitate`,
 * `strada` (tot restul: strada, numar, bloc, etaj...) si `postal_code`.
 *
 * `address` ramane textul complet, compus din ele, pentru email si afisare —
 * dar NU se mai desface la virgule. Strada clientului contine des virgule
 * ("Str. X 3, bloc 4, etaj 2") si, citita parts[0]/[1]/[2], "etaj 2" ajungea
 * localitate in admin, pe AWB si pe factura. Comenzile vechi au fost completate
 * o data din `address` (scripts/backfill-adresa.mjs).
 */
export type AdresaComenzii = { judet: string; localitate: string; strada: string; codPostal: string };

type CuAdresa = { county?: string | null; localitate?: string | null; strada?: string | null; postal_code?: string | null };

export function adresaComenzii(o: CuAdresa): AdresaComenzii {
  return {
    judet: (o.county || "").trim(),
    localitate: (o.localitate || "").trim(),
    strada: (o.strada || "").trim(),
    codPostal: (o.postal_code || "").trim(),
  };
}

/** Textul complet `address`, din bucati ("strada, localitate, judet"). */
export function compuneAdresa(a: Pick<AdresaComenzii, "judet" | "localitate" | "strada">): string {
  return [a.strada, a.localitate, a.judet].filter(Boolean).join(", ");
}

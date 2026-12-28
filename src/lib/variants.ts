/**
 * Variantele unui produs (arome, parfumuri, nuante, marimi).
 *
 * Fiecare varianta e un rand propriu in `products`: are cod, pret, stoc si poza
 * proprii, deci sincronizarea, cosul si comanda merg fara nimic special. Ce le
 * leaga sta in coloana `variants`, identica la toate randurile grupului:
 *
 *   [{ group: "A3363", axis: "Aroma", label: "Vanilie", sort: 2 }]
 *
 * `group` = source_id-ul produsului principal, singurul care apare in liste.
 * Randurile vechi au acolo doar nume copiate de la furnizor ({ id, name }) si nu
 * fac parte din niciun grup.
 */
export interface VariantInfo {
  group: string;
  axis: string;
  label: string;
  sort: number;
}

export function variantInfo(variants: unknown): VariantInfo | null {
  const v = Array.isArray(variants) ? variants[0] : null;
  if (!v || typeof v !== "object" || typeof v.group !== "string" || !v.label) return null;
  return { group: v.group, axis: String(v.axis || "Varianta"), label: String(v.label), sort: Number(v.sort) || 0 };
}

type Collapsed<T> = T & { variantGroup: string | null; variantCount: number };

/**
 * Un singur card pentru tot grupul: produsul principal, iar daca el e indisponibil
 * (deci ascuns), prima varianta ramasa. Ordinea listei se pastreaza.
 */
export function collapseVariants<T extends { source_id?: string | null; variants?: unknown }>(
  rows: T[]
): Array<Collapsed<T>> {
  const groups = new Map<string, { lead: T; leadSort: number; count: number }>();
  for (const r of rows) {
    const v = variantInfo(r.variants);
    if (!v) continue;
    const sort = r.source_id === v.group ? -Infinity : v.sort;
    const g = groups.get(v.group);
    if (!g) groups.set(v.group, { lead: r, leadSort: sort, count: 1 });
    else {
      g.count++;
      if (sort < g.leadSort) { g.lead = r; g.leadSort = sort; }
    }
  }
  return rows.flatMap((r): Array<Collapsed<T>> => {
    const v = variantInfo(r.variants);
    if (!v) return [{ ...r, variantGroup: null, variantCount: 1 }];
    const g = groups.get(v.group)!;
    return g.lead === r ? [{ ...r, variantGroup: v.group, variantCount: g.count }] : [];
  });
}

/** "14 variante", "23 de variante" — pentru cardurile din liste. */
export function variantCountLabel(count: number): string {
  const rest = count % 100;
  return `${count} ${rest === 0 || rest > 19 ? "de " : ""}variante`;
}

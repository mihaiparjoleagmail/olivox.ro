import Link from "next/link";
import type { VariantOption } from "@/lib/catalog-cache";

/**
 * Alegerea variantei. Fiecare optiune e un link catre pagina ei (pret, poza, cod
 * si stoc proprii), deci merge si fara JavaScript, iar Google ajunge la toate.
 * Fara prefetch: la 23 de parfumuri, fiecare vizita ar cere 22 de pagini degeaba.
 */
export default function VariantPicker({
  options, currentId, axis, categorySlug,
}: {
  options: VariantOption[];
  currentId: number;
  axis: string;
  categorySlug: string;
}) {
  const current = options.find((o) => o.id === currentId);
  if (options.length < 2) return null;
  return (
    <nav className="pd-variants" aria-label={`${axis}: alege varianta`}>
      <p className="pd-variants__label">
        {axis}: <strong>{current?.label}</strong>
        <span className="pd-variants__count"> ({options.length} disponibile)</span>
      </p>
      <ul className="pd-variants__list">
        {options.map((o) => (
          <li key={o.id}>
            <Link
              href={`/produse/${o.category || categorySlug}/${o.slug}`}
              prefetch={false}
              scroll={false}
              className="pd-variants__opt"
              aria-current={o.id === currentId ? "page" : undefined}
            >
              {o.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Mesajul de confirmare pe WhatsApp catre client, dupa o comanda.
// Personal, in numele celui care il trimite: Mirela de la olivox.ro (din admin)
// sau distribuitorul, cu adresa magazinului lui (din panou).
//
// Exemplu:
//   Bună, Ana! Sunt Mirela de la olivox.ro 🌿
//   Îți mulțumesc pentru comanda nr. 123, care conține:
//   • Olivox supliment antioxidant × 2
//   • Kalosnep
//   Totalul este de 412 lei, cu transportul inclus.
//   Îți pot trimite linkul de plată, ca să-ți expediez produsele?

export type ProdusWa = { product_name: string; quantity?: number | null };

export type DateWa = {
  /** Numele clientului, asa cum e pe comanda; in mesaj intra doar prenumele. */
  client: string;
  /** Cine trimite: „Mirela” sau numele distribuitorului. */
  expeditor: string;
  /** „olivox.ro” sau magazinul distribuitorului („ana.olivox.ro”), fara https://. */
  domeniu: string;
  id: number | string;
  produse: ProdusWa[];
  /** Totalul comenzii, cu transport (orders.order_value). */
  total: number;
};

/** „https://ana.olivox.ro/” -> „ana.olivox.ro” */
export const domeniuDinUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

// 189 -> „189”, 412.5 -> „412,50”
const lei = (n: number) =>
  n.toLocaleString("ro-RO", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function mesajConfirmare(d: DateWa): string {
  const prenume = d.client.trim().split(/\s+/)[0] || d.client.trim();
  const produse = d.produse
    .filter((p) => p.product_name?.trim())
    .map((p) => `${p.product_name.trim()}${p.quantity && p.quantity > 1 ? ` × ${p.quantity}` : ""}`);

  const salut = `Bună${prenume ? `, ${prenume}` : ""}! Sunt ${d.expeditor} de la ${d.domeniu} 🌿`;
  const comanda =
    produse.length === 0
      ? `Îți mulțumesc pentru comanda nr. ${d.id}.`
      : produse.length === 1
        ? `Îți mulțumesc pentru comanda nr. ${d.id}: ${produse[0]}.`
        : `Îți mulțumesc pentru comanda nr. ${d.id}, care conține:\n${produse.map((p) => `• ${p}`).join("\n")}`;

  return [
    salut,
    comanda,
    `Totalul este de ${lei(d.total || 0)} lei, cu transportul inclus.`,
    "Îți pot trimite linkul de plată, ca să-ți expediez produsele?",
  ].join("\n");
}

import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { getSiteConfig } from "@/lib/site-config";
import CosClient from "./CosClient";

export const metadata: Metadata = {
  title: "Coșul de cumpărături | Olivox",
  description: "Produsele alese, transportul și datele de livrare pentru comanda ta Snep.",
  alternates: { canonical: "https://olivox.ro/cos" },
  robots: { index: false, follow: true },
};

// Transportul (plajele) vine din site_config; golit la salvarea setarilor.
export const revalidate = 86400;

export default async function CosPage() {
  const { shippingCost, shippingTiers, shippingLabel, currency } = await getSiteConfig();
  return (
    <div className="page-wrapper">
      <Header />
      <CosClient
        shippingCost={shippingCost}
        shippingTiers={shippingTiers}
        shippingLabel={shippingLabel}
        currency={currency || "RON"}
      />
      <Footer />
    </div>
  );
}

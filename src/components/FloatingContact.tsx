"use client";

import { usePathname } from "next/navigation";
import { useConfig } from "@/lib/use-config";
import { trackEvent } from "@/lib/analytics";

// Buton flotant de WhatsApp, pe tot site-ul, in coltul din dreapta-jos — identic
// cu magicgift.ro (rotund, verde). Inainte, pe telefon era buton de apel
// („Suna”); acum e WhatsApp pe orice ecran. Stilurile stau in globals.css
// (.wa-fab): pe telefon e mai mic, iar cat e deschisa banda de cookie-uri urca
// deasupra ei (--consent-h, publicat de LayoutMetrics).
export default function FloatingContact() {
  const config = useConfig();
  const pathname = usePathname() || "";

  const phoneRaw = (config.phone || "").replace(/\D/g, "");
  if (!phoneRaw) return null;
  // Nu in admin si nici in panoul distribuitorului: acolo nu e un client care ne contacteaza.
  if (/^\/(admin|panou)(\/|$)/.test(pathname)) return null;

  const waNumber = phoneRaw.startsWith("40")
    ? phoneRaw
    : phoneRaw.startsWith("0")
    ? "40" + phoneRaw.slice(1)
    : "40" + phoneRaw;

  const label = "Scrie-ne pe WhatsApp";
  const href = `https://wa.me/${waNumber}?text=${encodeURIComponent("Bună, aș vrea informații despre o comandă")}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="wa-fab"
      aria-label={label}
      title={label}
      onClick={() => trackEvent("click_whatsapp", { channel: "whatsapp" })}
    >
      <svg className="wa-fab__icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true" focusable="false">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.71.306 1.263.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.247-.694.247-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.885-9.885 9.885M20.52 3.449C18.24 1.245 15.24 0 12.045 0 5.463 0 .104 5.359.101 11.945c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.652a11.96 11.96 0 0 0 5.71 1.454h.005c6.582 0 11.941-5.359 11.944-11.945a11.86 11.86 0 0 0-3.473-8.408" />
      </svg>
    </a>
  );
}

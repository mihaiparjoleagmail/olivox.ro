"use client";

import { useEffect } from "react";

// Publica pe <html> doua inaltimi, ca CSS-ul sa nu ghiceasca valori fixe:
//  --header-h  : header-ul sticky (.site-header). Din el coboara tot ce e
//                sticky / fix la top (cardul de previzualizare, sumarul
//                cosului, mini-preview-ul de pe telefon), altfel ar intra sub
//                header; si scroll-padding-top pentru ancore (#recenzii etc.).
//  --consent-h : banda de cookie-uri (doar daca primeste `consentSelector`),
//                ca butonul de WhatsApp sa urce deasupra ei cat e deschisa.
// Header-ul isi schimba inaltimea (telefon / desktop, meniu, cos), iar banda
// apare si dispare, deci: ResizeObserver pe ele + MutationObserver pe body
// pentru cand sunt montate / scoase. Actualizarea e grupata pe un frame.
export default function LayoutMetrics({ consentSelector }: { consentSelector?: string }) {
  useEffect(() => {
    const root = document.documentElement;
    const observate = new Set<Element>();
    let frame = 0;

    const masoara = () => {
      frame = 0;
      const header = document.querySelector<HTMLElement>(".site-header");
      root.style.setProperty("--header-h", `${header ? Math.round(header.getBoundingClientRect().height) : 0}px`);
      const banda = consentSelector ? document.querySelector<HTMLElement>(consentSelector) : null;
      if (consentSelector) {
        root.style.setProperty("--consent-h", `${banda ? Math.round(banda.getBoundingClientRect().height) : 0}px`);
      }
      for (const el of [header, banda]) {
        if (el && !observate.has(el)) { ro.observe(el); observate.add(el); }
      }
    };
    const programeaza = () => { if (!frame) frame = requestAnimationFrame(masoara); };

    const ro = new ResizeObserver(programeaza);
    const mo = new MutationObserver(programeaza);
    mo.observe(document.body, { childList: true, subtree: true });
    masoara();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
    };
  }, [consentSelector]);

  return null;
}

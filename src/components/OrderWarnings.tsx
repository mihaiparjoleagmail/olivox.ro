"use client";

// Avertismentele de plata din jurul butoanelor de comanda — ACELEASI texte si
// stiluri pe pagina de produs („Adaugă în coș”) si pe /cos („Plasează comanda”),
// plus fereastra de multumire de dupa comanda (semnata Mirela). Plata se face
// doar online, direct catre Snep; nu livram cu plata ramburs la curier.

import { useEffect } from "react";
import { useStore } from "@/lib/use-config";

/** Card bancar (banda + cip), in culoarea textului — randul „Plata online cu cardul”. */
function IconCard() {
  return (
    <svg className="pd-form__plata-icon" viewBox="0 0 48 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="40" height="26" rx="4" />
      <path d="M4 11h40" />
      <rect x="9" y="16" width="8" height="6" rx="1.5" />
      <path d="M24 22h12" />
    </svg>
  );
}

/** Deasupra butonului: randul „Plată online cu cardul” + alerta NU LIVRĂM CU PLATA LA CURIER. */
export function WarningsAbove() {
  return (
    <>
      <div className="pd-form__plata">
        <IconCard />
        <span>
          <strong>Plată online cu cardul</strong>
          <small>primești linkul securizat de plată după confirmarea comenzii</small>
        </span>
      </div>
      <p className="pd-form__alerta">⚠️ NU LIVRĂM CU PLATA LA CURIER</p>
    </>
  );
}

/** Sub buton: chenarul rosu punctat despre plata catre SNEP. */
export function WarningBelow() {
  return (
    <p style={{
      marginTop: "0.75rem",
      padding: "0.6rem 0.9rem",
      border: "1.5px dashed #dc2626",
      borderRadius: "6px",
      color: "#dc2626",
      fontSize: "0.82rem",
      lineHeight: "1.45",
      textAlign: "center",
    }}>
      ⚠️ Plata se efectuează online, direct către SNEP. După verificarea comenzii, vei primi pe WhatsApp sau e-mail linkul securizat de plată cu cardul. Olivox nu încasează contravaloarea produselor.
    </p>
  );
}

/** Fereastra de multumire dupa plasarea comenzii. Se inchide cu butonul / fundalul / Esc. */
export function ThanksModal({ onClose }: { onClose: () => void }) {
  // In magazinul unui distribuitor semneaza el (el contacteaza clientul).
  const store = useStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  return (
    <div className="pd-thanks-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pd-thanks" role="dialog" aria-modal="true" aria-labelledby="pd-thanks-title">
        <div className="pd-thanks__mark" aria-hidden="true">✓</div>
        <h3 id="pd-thanks-title">Vă mulțumim pentru comandă!</h3>
        <p>Vă voi contacta în cel mai scurt timp pentru a vă îndruma cum să procedați cu plata <strong>ONLINE</strong>.</p>
        <p className="pd-thanks__alerta">Rețineți că nu se <strong>LIVREAZĂ PRODUSE CU PLATA RAMBURS LA CURIER</strong>.</p>
        <p className="pd-thanks__semnatura">{store?.name || "Mirela"}</p>
        <button type="button" className="pd-thanks__btn" onClick={onClose} autoFocus>Am înțeles</button>
      </div>
    </div>
  );
}

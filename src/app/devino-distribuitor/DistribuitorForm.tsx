"use client";

import { useState } from "react";
import { getSource } from "@/lib/tracking";
import { trackEvent } from "@/lib/analytics";

// Formularul rapid de inscriere: nume, telefon, email + acord GDPR.
export default function DistribuitorForm() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!consent) { setError("Bifează acordul pentru prelucrarea datelor, ca să te putem contacta."); return; }
    setSending(true);
    try {
      let source = "";
      try { const s = getSource(); source = [s.source, s.medium].filter(Boolean).join(" / "); } catch {}
      const r = await fetch("/api/distribuitori", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email, consent, website, source }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || "Nu am putut trimite cererea. Încearcă din nou."); return; }
      setDone(true);
      try { trackEvent("generate_lead", { lead_type: "distribuitor" }); } catch {}
    } catch {
      setError("Nu am putut trimite cererea. Verifică conexiunea și încearcă din nou.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="dist-form dist-form--done" role="status">
        <div className="dist-form__star" aria-hidden="true">★</div>
        <h3>Mulțumim, {name.split(" ")[0] || "am primit cererea"}!</h3>
        <p>Am primit cererea ta. Te sunăm în cel mult 1–2 zile lucrătoare, ca să-ți explicăm pașii și să răspundem la întrebări. Nu ai nicio obligație până nu decizi tu.</p>
      </div>
    );
  }

  return (
    <form className="pd-form dist-form" onSubmit={submit} noValidate>
      <div className="eyebrow">Înscriere rapidă</div>
      <h3 className="dist-form__title">Lasă-ne datele și te sunăm noi</h3>
      <div className="pd-form__row">
        <label htmlFor="d-name">Nume complet *</label>
        <input id="d-name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="pd-form__row">
        <label htmlFor="d-phone">Telefon *</label>
        <input id="d-phone" type="tel" required autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="pd-form__row">
        <label htmlFor="d-email">Email *</label>
        <input id="d-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)}
        style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} aria-hidden="true" />
      <label className="dist-form__consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Sunt de acord să fiu contactat(ă) telefonic sau pe email în legătură cu activitatea de distribuitor, conform <a href="/politica-confidentialitate" target="_blank" rel="noopener">politicii de confidențialitate</a>.</span>
      </label>
      {error && <p className="pd-form__error" role="alert">{error}</p>}
      <button type="submit" className="pd-form__submit" disabled={sending}>
        {sending ? "Se trimite..." : "★ Vreau să devin distribuitor"}
      </button>
      <p className="dist-form__note">Înscrierea pe site nu te obligă la nimic și nu costă nimic.</p>
    </form>
  );
}

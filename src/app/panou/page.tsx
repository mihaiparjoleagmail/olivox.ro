"use client";

// Panoul distribuitorului: intrare cu link pe email, comenzile din magazinul
// lui (cu status), linkul de distribuit, profilul magazinului, echipa.

import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PanelOrders from "./PanelOrders";
import PanelAbandoned from "./PanelAbandoned";
import PanelStats from "./PanelStats";

interface Me {
  id: number; name: string; email: string; phone: string; slug: string; snep_code: string | null; store_url: string;
  display_name: string; whatsapp: string; bio: string; photo_url: string; has_password: boolean;
  team: { id: number; name: string; slug: string | null; approved_at: string | null }[];
  team_pending: number;
}


type Tab = "comenzi" | "abandonate" | "link" | "statistici" | "profil" | "echipa";


export default function PanouPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "login" | "in">("loading");
  const [tab, setTab] = useState<Tab>("comenzi");
  const [loginError, setLoginError] = useState("");
  // cosuri abandonate nerezolvate: bulina de pe fila, ca in admin
  const [abandonedCount, setAbandonedCount] = useState(0);

  const loadMe = useCallback(async () => {
    const r = await fetch("/api/panou/me", { cache: "no-store" });
    if (r.ok) { setMe(await r.json()); setState("in"); } else setState("login");
  }, []);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t");
    if (t) {
      // linkul din email: il schimbam pe sesiune si il scoatem din bara de adresa
      fetch("/api/panou/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t }) })
        .then(async (r) => {
          // pastram ?comanda=ID (linkul din emailul de comanda noua deschide fisa ei)
          const c = new URLSearchParams(window.location.search).get("comanda");
          window.history.replaceState({}, "", c ? `/panou?comanda=${encodeURIComponent(c)}` : "/panou");
          if (!r.ok) setLoginError((await r.json().catch(() => ({}))).error || "Linkul nu mai e valabil.");
          loadMe();
        });
    } else loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (state !== "in") return;
    fetch("/api/panou/abandoned", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (Array.isArray(d)) setAbandonedCount(d.filter((c: { resolved_at: string | null }) => !c.resolved_at).length); })
      .catch(() => {});
  }, [state]);

  const logout = async () => {
    await fetch("/api/panou/session", { method: "DELETE" });
    setMe(null);
    setState("login");
  };

  return (
    <div className="page-wrapper">
      <Header />
      <main className="panou">
        {state === "loading" && <p className="panou__muted">Se încarcă...</p>}
        {state === "login" && <Login initialError={loginError} />}
        {state === "in" && me && (
          <>
            <div className="panou__head">
              <div>
                <div className="eyebrow">★ Panoul distribuitorului</div>
                <h1>Bună, {(me.display_name || me.name).split(" ")[0]}!</h1>
                {me.store_url && <a href={me.store_url} target="_blank" rel="noopener" className="panou__store">{me.slug}.olivox.ro ↗</a>}
              </div>
              <button type="button" className="panou__logout" onClick={logout}>Ieși</button>
            </div>
            <nav className="panou__tabs" aria-label="Secțiuni panou">
              {([["comenzi", "Comenzi"], ["abandonate", "Coșuri abandonate"], ["link", "Linkul meu"], ["statistici", "Statistici"], ["profil", "Profil"], ["echipa", `Echipa (${me.team.length})`]] as [Tab, string][]).map(([k, l]) => (
                <button key={k} type="button" className={`panou__tab${tab === k ? " panou__tab--on" : ""}`} onClick={() => setTab(k)}>
                  {l}
                  {k === "abandonate" && abandonedCount > 0 && <span className="panou__tab-badge">{abandonedCount}</span>}
                </button>
              ))}
            </nav>
            {tab === "comenzi" && <PanelOrders storeUrl={me.store_url} />}
            {tab === "abandonate" && <PanelAbandoned storeUrl={me.store_url} onCount={setAbandonedCount} />}
            {tab === "link" && <ShareLink me={me} />}
            {tab === "statistici" && <PanelStats />}
            {tab === "profil" && <Profile me={me} onSaved={loadMe} />}
            {tab === "echipa" && <Team me={me} />}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}

function Login({ initialError }: { initialError: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(initialError), [initialError]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    if (mode === "password") {
      const r = await fetch("/api/panou/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const j = await r.json().catch(() => ({}));
      setBusy(false);
      if (r.ok) window.location.reload(); else setError(j.error || "Nu am putut intra.");
      return;
    }
    const r = await fetch("/api/panou/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) setSent(true); else setError(j.error || "Nu am putut trimite linkul.");
  };

  return (
    <div className="panou__login">
      <div className="eyebrow">★ Panoul distribuitorului</div>
      <h1>Intră în panou</h1>
      {sent ? (
        <p>Dacă adresa <strong>{email}</strong> aparține unui distribuitor aprobat, ți-am trimis pe email un link de intrare. Verifică și folderul Spam.</p>
      ) : (
        <form className="pd-form dist-form" onSubmit={submit}>
          <p style={{ margin: 0 }}>
            {mode === "password"
              ? "Intră cu adresa de email cu care te-ai înscris și parola ta."
              : "Scrie adresa de email cu care te-ai înscris și îți trimitem un link de intrare, fără parolă."}
          </p>
          <div className="pd-form__row">
            <label htmlFor="p-email">Email</label>
            <input id="p-email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === "password" && (
            <div className="pd-form__row">
              <label htmlFor="p-pass">Parola</label>
              <input id="p-pass" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}
          {error && <p className="pd-form__error" role="alert">{error}</p>}
          <button type="submit" className="pd-form__submit" disabled={busy}>
            {busy ? (mode === "password" ? "Se verifică..." : "Se trimite...") : mode === "password" ? "Intră" : "Trimite-mi linkul"}
          </button>
          <button type="button" className="panou__btn-sec panou__btn-sec--text" onClick={() => { setMode(mode === "password" ? "link" : "password"); setError(""); }}>
            {mode === "password" ? "Nu ai parolă sau ai uitat-o? Primește un link de intrare pe email" : "Am parolă: intru cu email și parolă"}
          </button>
          <p className="dist-form__note">Nu ești încă distribuitor? <a href="/devino-distribuitor">Înscrie-te aici</a>.</p>
        </form>
      )}
    </div>
  );
}

function ShareLink({ me }: { me: Me }) {
  const [copied, setCopied] = useState(false);
  const url = me.store_url;
  const text = `Uite magazinul meu online cu produse naturiste Snep: ${url}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };
  return (
    <div className="panou__card">
      <h2>Linkul magazinului tău</h2>
      <div className="panou__link">
        <code>{url}</code>
        <button type="button" className="pd-form__submit" onClick={copy}>{copied ? "Copiat ✓" : "Copiază"}</button>
      </div>
      <div className="panou__share">
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">WhatsApp</a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener">Facebook</a>
        <a href={`mailto:?subject=${encodeURIComponent("Magazinul meu Snep")}&body=${encodeURIComponent(text)}`}>Email</a>
      </div>
      <h3>Cum funcționează</h3>
      <ul className="panou__list">
        <li>Oricine intră prin linkul tău îți este atribuit <strong>30 de zile</strong>, chiar dacă revine mai târziu direct pe olivox.ro.</li>
        <li>Poți trimite și linkul unui produs anume: în adresa produsului scrie <strong>{me.slug}.olivox.ro</strong> în loc de olivox.ro (de exemplu <code>{me.slug}.olivox.ro/olivox-supliment-antioxidant</code>).</li>
        <li>La fiecare comandă primești email; o confirmi cu clientul și îi trimiți linkul de plată din contul tău Snep.</li>
        <li>Nu publica produsele pe eMAG, OLX sau alte marketplace-uri: regulamentul Snep nu permite.</li>
      </ul>
    </div>
  );
}

function Profile({ me, onSaved }: { me: Me; onSaved: () => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ProfileForm me={me} onSaved={onSaved} />
      <PasswordForm me={me} onSaved={onSaved} />
    </div>
  );
}

/** Parola de acces: intrare cu email + parola pe olivox.ro/admin, <magazin>.olivox.ro/admin sau /panou. */
function PasswordForm({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && password !== confirm;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setMsg({ ok: false, text: "Parola trebuie să aibă cel puțin 8 caractere." }); return; }
    if (password !== confirm) { setMsg({ ok: false, text: "Cele două parole nu sunt la fel. Scrie-le din nou." }); return; }
    setBusy(true);
    const r = await fetch("/api/panou/password", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, confirm }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setPassword(""); setConfirm(""); setMsg({ ok: true, text: "Parola a fost salvată. De acum intri cu emailul și parola ta." }); onSaved(); }
    else setMsg({ ok: false, text: j.error || "Nu am putut salva parola." });
  };

  return (
    <form className="pd-form panou__card" onSubmit={save}>
      <h2>Parola de acces</h2>
      <p className="panou__muted" style={{ margin: 0 }}>
        {me.has_password ? "Ai deja o parolă. O poți schimba aici." : "Setează-ți o parolă ca să intri oricând în panou, fără link pe email."}{" "}
        Utilizatorul este adresa ta de email: <strong>{me.email}</strong>. Intri de pe <strong>olivox.ro/admin</strong>
        {me.slug ? <>, <strong>{me.slug}.olivox.ro/admin</strong></> : null} sau <strong>olivox.ro/panou</strong>.
      </p>
      <input type="email" value={me.email} autoComplete="username" readOnly hidden />
      <div className="pd-form__row">
        <label htmlFor="pw-1">{me.has_password ? "Parola nouă" : "Parola"} (minim 8 caractere)</label>
        <input id="pw-1" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="pd-form__row">
        <label htmlFor="pw-2">Scrie parola încă o dată</label>
        <input id="pw-2" type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} />
      </div>
      {mismatch && <p className="pd-form__error" role="alert">Parolele nu sunt la fel.</p>}
      {msg && <p className={msg.ok ? "panou__ok" : "pd-form__error"} role="status">{msg.text}</p>}
      <button type="submit" className="pd-form__submit" disabled={busy || mismatch}>{busy ? "Se salvează..." : "Salvează parola"}</button>
    </form>
  );
}

function ProfileForm({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [f, setF] = useState({ display_name: me.display_name, whatsapp: me.whatsapp, bio: me.bio, photo_url: me.photo_url });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/panou/photo", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) setF((x) => ({ ...x, photo_url: j.url })); else setMsg({ ok: false, text: j.error || "Poza nu s-a încărcat." });
  };

  const [over, setOver] = useState(false);
  const pick = (file: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setMsg({ ok: false, text: "Alege o poză JPG, PNG sau WEBP." }); return; }
    upload(file);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/panou/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: "Salvat. Modificările apar în magazin în câteva minute." } : { ok: false, text: j.error || "Nu am putut salva." });
    if (r.ok) onSaved();
  };

  return (
    <form className="pd-form panou__card" onSubmit={save}>
      <h2>Profilul magazinului</h2>
      <p className="panou__muted" style={{ margin: 0 }}>Așa te văd clienții în banda de sus a magazinului tău.</p>
      <label
        className={`panou__drop${over ? " panou__drop--over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const x = e.dataTransfer.files?.[0]; if (x) pick(x); }}
      >
        <span className="panou__photo">
          {f.photo_url ? <img src={f.photo_url} alt="" /> : <span aria-hidden="true">★</span>}
        </span>
        <span className="panou__drop-text">
          <strong>{busy ? "Se încarcă poza..." : f.photo_url ? "Trage aici o poză nouă sau apasă ca s-o schimbi" : "Trage poza aici sau apasă ca s-o alegi"}</strong>
          <small>JPG, PNG sau WEBP. O poză clară cu fața ta inspiră încredere.</small>
        </span>
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) pick(x); e.target.value = ""; }} />
        {f.photo_url && <button type="button" className="panou__btn-sec panou__btn-sec--text" onClick={(e) => { e.preventDefault(); setF({ ...f, photo_url: "" }); }}>Scoate</button>}
      </label>
      <div className="pd-form__row">
        <label htmlFor="pr-name">Numele afișat</label>
        <input id="pr-name" placeholder={me.name} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} />
      </div>
      <div className="pd-form__row">
        <label htmlFor="pr-wa">WhatsApp / telefon pentru clienți</label>
        <input id="pr-wa" type="tel" placeholder={me.phone} value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} />
      </div>
      <div className="pd-form__row">
        <label htmlFor="pr-bio">Câteva cuvinte despre tine (opțional)</label>
        <textarea id="pr-bio" rows={3} maxLength={400} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
      </div>
      {msg && <p className={msg.ok ? "panou__ok" : "pd-form__error"} role="status">{msg.text}</p>}
      <button type="submit" className="pd-form__submit" disabled={busy}>{busy ? "Se salvează..." : "Salvează"}</button>
      <p className="panou__muted" style={{ margin: 0, fontSize: "0.8rem" }}>Email de cont: {me.email}{me.snep_code ? ` · cod Snep ${me.snep_code}` : ""}. Pentru schimbarea lor scrie-ne.</p>
    </form>
  );
}

function Team({ me }: { me: Me }) {
  return (
    <div className="panou__card">
      <h2>Echipa ta</h2>
      <p className="panou__muted">Distribuitorii înscriși prin magazinul tău (sau trecuți sub tine). Cine se înscrie de pe <a href={`${me.store_url}/devino-distribuitor`} target="_blank" rel="noopener">{me.slug}.olivox.ro/devino-distribuitor</a> ajunge în echipa ta după aprobare.</p>
      {me.team_pending > 0 && <p><strong>{me.team_pending}</strong> {me.team_pending === 1 ? "cerere așteaptă" : "cereri așteaptă"} aprobarea.</p>}
      {me.team.length ? (
        <ul className="panou__list">
          {me.team.map((t) => (
            <li key={t.id}>
              <strong>{t.name}</strong>{t.slug && <> · <a href={`https://${t.slug}.olivox.ro`} target="_blank" rel="noopener">{t.slug}.olivox.ro</a></>}
            </li>
          ))}
        </ul>
      ) : <p>Încă nimeni în echipă.</p>}
    </div>
  );
}

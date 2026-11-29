"use client";

// Panoul distribuitorului: intrare cu link pe email, comenzile din magazinul
// lui (cu status), linkul de distribuit, profilul magazinului, echipa.

import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

interface Me {
  id: number; name: string; email: string; phone: string; slug: string; snep_code: string | null; store_url: string;
  display_name: string; whatsapp: string; bio: string; photo_url: string;
  team: { id: number; name: string; slug: string | null; approved_at: string | null }[];
  team_pending: number;
}
interface OrderItem { product_name: string; quantity: number; line_total?: number }
interface PanelOrder {
  id: number; created_at: string; status: string; customer_name: string; customer_phone: string; customer_email: string;
  address: string; postal_code?: string; birth_date?: string; observations?: string; product_name: string; quantity: number;
  items?: OrderItem[] | null; order_value?: number; shipping_cost?: number; awb?: string | null;
}

const STATUSES = ["in procesare", "finalizata", "livrat", "anulata", "retur"];
const STATUS_LABEL: Record<string, string> = { "in procesare": "Nouă / în lucru", finalizata: "Plătită / confirmată", livrat: "Livrată", anulata: "Anulată", retur: "Retur" };
const STATUS_COLOR: Record<string, string> = { "in procesare": "#f59e0b", finalizata: "#10b981", livrat: "#059669", anulata: "#6b7280", retur: "#dc2626" };

type Tab = "comenzi" | "link" | "profil" | "echipa";

const wa = (phone: string) => phone.replace(/\D/g, "").replace(/^0/, "40");

export default function PanouPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "login" | "in">("loading");
  const [tab, setTab] = useState<Tab>("comenzi");
  const [loginError, setLoginError] = useState("");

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
          window.history.replaceState({}, "", "/panou");
          if (!r.ok) setLoginError((await r.json().catch(() => ({}))).error || "Linkul nu mai e valabil.");
          loadMe();
        });
    } else loadMe();
  }, [loadMe]);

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
              {([["comenzi", "Comenzi"], ["link", "Linkul meu"], ["profil", "Profil"], ["echipa", `Echipa (${me.team.length})`]] as [Tab, string][]).map(([k, l]) => (
                <button key={k} type="button" className={`panou__tab${tab === k ? " panou__tab--on" : ""}`} onClick={() => setTab(k)}>{l}</button>
              ))}
            </nav>
            {tab === "comenzi" && <Orders />}
            {tab === "link" && <ShareLink me={me} />}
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
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(initialError), [initialError]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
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
          <p style={{ margin: 0 }}>Scrie adresa de email cu care te-ai înscris și îți trimitem un link de intrare, fără parolă.</p>
          <div className="pd-form__row">
            <label htmlFor="p-email">Email</label>
            <input id="p-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p className="pd-form__error" role="alert">{error}</p>}
          <button type="submit" className="pd-form__submit" disabled={busy}>{busy ? "Se trimite..." : "Trimite-mi linkul"}</button>
          <p className="dist-form__note">Nu ești încă distribuitor? <a href="/devino-distribuitor">Înscrie-te aici</a>.</p>
        </form>
      )}
    </div>
  );
}

function Orders() {
  const [orders, setOrders] = useState<PanelOrder[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/panou/orders", { cache: "no-store" });
    setOrders(r.ok ? await r.json() : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: number, status: string) => {
    setErr("");
    const r = await fetch("/api/panou/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error || "Nu am putut schimba statusul."); return; }
    setOrders((o) => (o || []).map((x) => (x.id === id ? { ...x, status } : x)));
  };

  if (!orders) return <p className="panou__muted">Se încarcă comenzile...</p>;
  if (!orders.length) {
    return (
      <div className="panou__empty">
        <p><strong>Nicio comandă încă.</strong></p>
        <p>Comenzile plasate prin magazinul tău (sau în 30 de zile după ce cineva l-a deschis) apar aici și îți vin pe email. Trimite linkul din fila „Linkul meu”.</p>
      </div>
    );
  }
  const shown = filter ? orders.filter((o) => o.status === filter) : orders;
  return (
    <div>
      <div className="panou__filters">
        <button type="button" className={`panou__chip${!filter ? " panou__chip--on" : ""}`} onClick={() => setFilter("")}>Toate ({orders.length})</button>
        {STATUSES.map((s) => {
          const c = orders.filter((o) => o.status === s).length;
          return c ? <button key={s} type="button" className="panou__chip" style={filter === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} onClick={() => setFilter(s)}>{STATUS_LABEL[s]} ({c})</button> : null;
        })}
      </div>
      {err && <p className="pd-form__error" role="alert">{err}</p>}
      <div className="panou__orders">
        {shown.map((o) => {
          const items: OrderItem[] = Array.isArray(o.items) && o.items.length ? o.items : [{ product_name: o.product_name, quantity: o.quantity }];
          const isOpen = open === o.id;
          return (
            <article key={o.id} className="panou__order">
              <button type="button" className="panou__order-head" onClick={() => setOpen(isOpen ? null : o.id)} aria-expanded={isOpen}>
                <strong>#{o.id}</strong>
                <span>{o.customer_name}</span>
                <span className="panou__badge" style={{ background: STATUS_COLOR[o.status] || "#6b7280" }}>{STATUS_LABEL[o.status] || o.status}</span>
                <span className="panou__order-total">{o.order_value} RON</span>
                <span className="panou__muted panou__order-date">{new Date(o.created_at).toLocaleDateString("ro-RO")}</span>
              </button>
              {isOpen && (
                <div className="panou__order-body">
                  <div className="panou__contact">
                    <a href={`tel:${o.customer_phone}`}>📞 {o.customer_phone}</a>
                    <a href={`https://wa.me/${wa(o.customer_phone)}`} target="_blank" rel="noopener">WhatsApp</a>
                    {o.customer_email && <a href={`mailto:${o.customer_email}`}>✉ {o.customer_email}</a>}
                  </div>
                  <ul className="panou__items">
                    {items.map((it, i) => <li key={i}>{it.product_name} × {it.quantity}{it.line_total ? ` — ${it.line_total} RON` : ""}</li>)}
                    <li className="panou__muted">Transport: {o.shipping_cost ? `${o.shipping_cost} RON` : "gratuit"} · <strong>Total: {o.order_value} RON</strong></li>
                  </ul>
                  <p className="panou__addr">{o.address}{o.postal_code ? `, ${o.postal_code}` : ""}{o.birth_date ? ` · născut(ă) ${o.birth_date}` : ""}</p>
                  {o.observations && <p className="panou__muted">Observații: {o.observations}</p>}
                  {o.awb && <p className="panou__muted">AWB: {o.awb}</p>}
                  <div className="panou__statuses">
                    {STATUSES.map((s) => (
                      <button key={s} type="button" className="panou__chip" style={o.status === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} onClick={() => setStatus(o.id, s)}>{STATUS_LABEL[s]}</button>
                    ))}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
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

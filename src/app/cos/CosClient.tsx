"use client";

// Pagina /cos: produsele din cos (cantitate, scoatere), totalul cu transportul
// aplicat O SINGURA DATA pe valoarea intregului cos, si formularul de livrare
// (acelasi ca vechiul formular de pe pagina de produs: judet / localitate /
// strada in coloane separate, data nasterii, cod postal).
//
// Serverul (/api/orders + lib/order-pricing.ts) recalculeaza totul cu aceeasi
// functie (computeCartTotals). Daca preturile s-au schimbat intre timp,
// raspunde 409 cu preturile corecte, iar cosul se actualizeaza singur.

import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "@/components/CartProvider";
import { WarningsAbove, WarningBelow, ThanksModal } from "@/components/OrderWarnings";
import { CART_CONTACT_KEY, MAX_QUANTITY, computeCartTotals, normalizeQuantity } from "@/lib/cart";
import { type ShippingTier } from "@/lib/shipping";
import { trackEvent } from "@/lib/analytics";
import { getSource } from "@/lib/tracking";

/** Pune punctele singur pe masura ce se tasteaza: 01011990 -> 01.01.1990 */
function maskBirthDate(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

/** Aceeasi regula ca pe server (/api/orders): dd.mm.yyyy si data sa existe. */
function isValidBirthDate(value: string): boolean {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!m) return false;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return false;
  return d <= new Date() && year >= 1900;
}

/** Tab deschis din admin („Detalii” la un coș abandonat): nu se salvează ca abandonat, fără analytics. */
const ADMIN_VIEW_KEY = "olivox_admin_cart_view";
function isAdminView(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("admin") === "1" || sessionStorage.getItem(ADMIN_VIEW_KEY) === "1";
  } catch {
    return false;
  }
}

interface Contact {
  name: string;
  phone: string;
  email: string;
  birthDate: string;
  postalCode: string;
  strada: string;
  judetId: string;
  judetName: string;
  localitate: string;
}

const EMPTY_CONTACT: Contact = { name: "", phone: "", email: "", birthDate: "", postalCode: "", strada: "", judetId: "", judetName: "", localitate: "" };

function loadContact(): Contact {
  try {
    const raw = window.localStorage.getItem(CART_CONTACT_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === "object" ? { ...EMPTY_CONTACT, ...v } : EMPTY_CONTACT;
  } catch {
    return EMPTY_CONTACT;
  }
}

export default function CosClient({
  shippingCost,
  shippingTiers,
  shippingLabel,
  currency,
}: {
  shippingCost: number;
  shippingTiers: ShippingTier[];
  shippingLabel: string;
  currency: string;
}) {
  const cart = useCart();
  const [contact, setContactState] = useState<Contact>(EMPTY_CONTACT);
  const [contactLoaded, setContactLoaded] = useState(false);
  const [observations, setObservations] = useState("");
  const [judeteList, setJudeteList] = useState<{ id: number; name: string }[]>([]);
  const [localitatiList, setLocalitatiList] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [success, setSuccess] = useState<{ id?: number; total: number } | null>(null);
  const [thanksOpen, setThanksOpen] = useState(true);
  const closeThanks = useCallback(() => setThanksOpen(false), []);
  const sessionIdRef = useRef<string | null>(null);
  const adminRef = useRef(isAdminView());
  const [adminView, setAdminView] = useState(false);
  useEffect(() => { setAdminView(adminRef.current); }, []);
  const submittedRef = useRef(false);

  const totals = computeCartTotals(cart.items, { shippingCost, shippingTiers });
  const set = (patch: Partial<Contact>) => setContactState((c) => ({ ...c, ...patch }));

  // Datele de contact raman in browserul clientului: nu le retasteaza la urmatoarea comanda.
  // Linkul de recuperare (/cos?recuperare=..., din emailul / SMS-ul de cos abandonat) reface
  // cosul si completeaza formularul cu datele lasate atunci. Fara reducere.
  const { clear: clearCart, add: addToCart } = cart;
  useEffect(() => {
    const local = loadContact();
    const params = new URLSearchParams(window.location.search);
    const token = params.get("recuperare");
    if (!token) {
      setContactState(local);
      setContactLoaded(true);
      return;
    }
    const adminView = params.get("admin") === "1";
    if (adminView) { try { sessionStorage.setItem(ADMIN_VIEW_KEY, "1"); } catch {} }
    const q = new URLSearchParams({ t: token, c: params.get("c") || "", ...(adminView ? { admin: "1" } : {}) });
    fetch(`/api/orders/recuperare?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: Parameters<typeof addToCart>[0][]; contact?: Partial<Contact> } | null) => {
        if (data?.items?.length) {
          clearCart();
          for (const it of data.items) addToCart(it);
        }
        const saved = Object.fromEntries(Object.entries(data?.contact || {}).filter(([, v]) => typeof v === "string" && v));
        setContactState({ ...local, ...saved });
      })
      .catch(() => setContactState(local))
      .finally(() => {
        setContactLoaded(true);
        params.delete("recuperare");
        params.delete("c");
        params.delete("admin");
        const rest = params.toString();
        window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
      });
  }, [clearCart, addToCart]);
  useEffect(() => {
    if (!contactLoaded) return;
    try { window.localStorage.setItem(CART_CONTACT_KEY, JSON.stringify(contact)); } catch {}
  }, [contact, contactLoaded]);

  useEffect(() => {
    fetch("/api/judete").then((r) => r.json()).then((data) => {
      if (Array.isArray(data)) setJudeteList(data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!contact.judetId) { setLocalitatiList([]); return; }
    fetch(`/api/localitati?judetId=${contact.judetId}`).then((r) => r.json()).then((data) => {
      if (Array.isArray(data)) setLocalitatiList(data);
    }).catch(() => {});
  }, [contact.judetId]);

  // begin_checkout o data, cand cosul s-a incarcat si nu e gol.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (!cart.hydrated || checkoutTracked.current || cart.items.length === 0 || adminRef.current) return;
    checkoutTracked.current = true;
    trackEvent("begin_checkout", {
      currency,
      value: totals.total,
      items: cart.items.map((it) => ({ item_id: it.productId, item_name: it.name, quantity: it.quantity, price: it.price })),
      content_ids: cart.items.map((it) => String(it.productId)),
      contents: cart.items.map((it) => ({ id: String(it.productId), quantity: it.quantity })),
      content_type: "product",
      num_items: totals.units,
    });
  }, [cart.hydrated, cart.items, currency, totals.total, totals.units]);

  // ── Cos abandonat: tot cosul + datele de contact, in abandoned_carts ──
  const combinedAddress = [contact.strada.trim(), contact.localitate, contact.judetName].filter(Boolean).join(", ");
  const hasContactInfo = !!(contact.name.trim() || contact.phone.trim() || contact.email.trim());
  const buildBeacon = () => {
    if (!hasContactInfo || cart.items.length === 0) return null;
    const first = cart.items[0];
    const n = cart.items.length;
    return {
      customer_name: contact.name.trim(),
      customer_phone: contact.phone.trim(),
      customer_email: contact.email.trim(),
      address: combinedAddress,
      product_id: first.productId,
      product_name: n > 1 ? `${first.name} (+${n - 1} ${n - 1 === 1 ? "produs" : "produse"})` : first.name,
      product_slug: first.slug,
      url: typeof window !== "undefined" ? window.location.href : "",
      snapshot: {
        items: cart.items.map((it) => ({
          product_id: it.productId,
          product_name: it.name,
          product_slug: it.slug,
          quantity: it.quantity,
          unit_price: it.price,
          line_total: it.price * it.quantity,
          page_path: it.pagePath,
        })),
        quantity: totals.units,
        birth_date: contact.birthDate,
        postal_code: contact.postalCode,
        // Adresa pe bucati: linkul de recuperare (email / SMS) reface formularul complet.
        strada: contact.strada.trim(),
        judet_id: contact.judetId,
        judet_name: contact.judetName,
        localitate: contact.localitate,
        observations: observations.trim(),
        currency,
        products_total: totals.productsTotal,
        shipping_cost: totals.shipping,
        total: totals.total,
        // de unde a venit (Google, Facebook, direct...), ca la comenzi
        source: getSource(),
      },
    };
  };
  const beaconRef = useRef<ReturnType<typeof buildBeacon>>(null);
  beaconRef.current = success || adminRef.current ? null : buildBeacon();

  useEffect(() => {
    if (typeof window === "undefined") return;
    let sid = sessionStorage.getItem("cart_session_id");
    if (!sid) {
      sid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem("cart_session_id", sid);
    }
    sessionIdRef.current = sid;
    const fire = () => {
      const payload = beaconRef.current;
      if (submittedRef.current || !payload) return;
      try {
        navigator.sendBeacon("/api/orders/log-abandoned", new Blob([JSON.stringify({ ...payload, session_id: sid })], { type: "application/json" }));
      } catch {}
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") fire(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", fire);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", fire);
    };
  }, []);

  // Debounced: 1,5 s dupa orice schimbare (date sau cos).
  const beaconKey = JSON.stringify(beaconRef.current);
  useEffect(() => {
    if (success || !beaconRef.current) return;
    const sid = sessionIdRef.current;
    if (!sid) return;
    const timer = setTimeout(() => {
      const payload = beaconRef.current;
      if (submittedRef.current || !payload) return;
      fetch("/api/orders/log-abandoned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, session_id: sid }),
        keepalive: true,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [beaconKey, success]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.items.length === 0) return;
    if (!isValidBirthDate(contact.birthDate)) {
      setErrorMsg("Introdu data nașterii în formatul zz.ll.aaaa (ex. 04.09.1985).");
      return;
    }
    if (!/^\d{6}$/.test(contact.postalCode)) {
      setErrorMsg("Codul poștal trebuie să aibă 6 cifre.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.items.map((it) => ({
            product_id: it.productId,
            product_name: it.name,
            product_slug: it.slug,
            quantity: it.quantity,
            image_url: it.image,
            page_path: it.pagePath,
          })),
          customer_name: contact.name,
          customer_phone: contact.phone,
          customer_email: contact.email,
          birth_date: contact.birthDate,
          postal_code: contact.postalCode,
          address: combinedAddress,
          // Adresa si pe bucati, in coloane separate — vezi @/lib/address.
          county: contact.judetName,
          localitate: contact.localitate,
          strada: contact.strada.trim(),
          observations,
          order_source: getSource().label,
          // Serverul recalculeaza tot; daca suma difera cu peste 1 leu, raspunde 409.
          products_value: totals.productsTotal,
          shipping_cost: totals.shipping,
          order_value: totals.total,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        if (data?.expected?.unit_prices) cart.applyPrices(data.expected.unit_prices);
        if (Array.isArray(data?.missing)) for (const id of data.missing) cart.remove(Number(id));
        throw new Error(data?.error || "Coșul s-a actualizat. Verifică totalul și trimite din nou.");
      }
      if (!res.ok) throw new Error(data?.error || "Eroare la plasarea comenzii");

      const items = cart.items.map((it) => ({ item_id: it.productId, item_name: it.name, quantity: it.quantity, price: it.price }));
      const total = Number(data?.order_value) || totals.total;
      trackEvent("purchase", {
        transaction_id: data?.id ? String(data.id) : undefined,
        currency,
        value: total,
        shipping: Number(data?.shipping_cost) || totals.shipping,
        items,
        content_ids: cart.items.map((it) => String(it.productId)),
        contents: cart.items.map((it) => ({ id: String(it.productId), quantity: it.quantity, item_price: it.price })),
        content_type: "product",
        num_items: totals.units,
      });
      submittedRef.current = true;
      if (sessionIdRef.current) {
        fetch(`/api/orders/log-abandoned?session_id=${encodeURIComponent(sessionIdRef.current)}`, { method: "DELETE", keepalive: true }).catch(() => {});
        sessionStorage.removeItem("cart_session_id");
      }
      setSuccess({ id: data?.id, total });
      setThanksOpen(true);
      setObservations("");
      cart.clear();
      window.scrollTo({ top: 0 });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Eroare");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <section className="cart-page">
        {thanksOpen && <ThanksModal onClose={closeThanks} />}
        <div className="pd-success">
          <h3>Mulțumim pentru comandă{success.id ? ` #${success.id}` : ""}!</h3>
          <p>Te contactăm în cel mai scurt timp pentru confirmare. Total de plată: <strong>{success.total} {currency}</strong>.</p>
          <p>
            Plata se efectuează online, direct către Snep. După verificarea comenzii primești pe WhatsApp
            sau e-mail linkul securizat de plată cu cardul. Olivox nu încasează contravaloarea produselor
            și nu se plătește nimic la curier.
          </p>
          <p><a href="/" className="cart-link">Înapoi la produse</a></p>
        </div>
      </section>
    );
  }

  if (!cart.hydrated) {
    return <section className="cart-page"><h1 className="cart-page__title">Coșul tău</h1><p className="cart-empty">Se încarcă…</p></section>;
  }

  if (cart.items.length === 0) {
    return (
      <section className="cart-page">
        <h1 className="cart-page__title">Coșul tău</h1>
        <div className="cart-empty">
          <p>Coșul este gol.</p>
          <a href="/categorii" className="pd-form__submit cart-empty__btn">Vezi produsele</a>
        </div>
      </section>
    );
  }

  return (
    <section className="cart-page">
      {adminView && (
        <p className="cart-admin-note" role="status">
          Mod admin: coșul clientului, refăcut din „Coșuri abandonate”. Nu se salvează ca abandonat și nu se trimite nimic clientului.
        </p>
      )}
      <div className="cart-page__head">
        <h1 className="cart-page__title">Coșul tău <span className="cart-page__count">({totals.units} {totals.units === 1 ? "produs" : "produse"})</span></h1>
        <a href="/" className="cart-link cart-link--head">← Continuă cumpărăturile</a>
      </div>

      {/* Desktop: produsele + datele de livrare in stanga, sumarul (fix la derulare) in dreapta.
          Telefon: aceeasi ordine, una sub alta — sumarul cu butonul ajunge la final. */}
      <div className="cart-layout">
      <div className="cart-main">
      <div className="cart-card">
      <h2 className="cart-card__title">Produse</h2>
      <ul className="cart-list">
        {cart.items.map((it) => (
          <li key={it.productId} className="cart-row">
            {it.image ? (
              <img className="cart-row__img" src={it.image} alt="" width={64} height={64} loading="lazy" decoding="async" />
            ) : (
              <span className="cart-row__img" aria-hidden="true" />
            )}
            <div className="cart-row__info">
              {it.pagePath ? <a href={it.pagePath} className="cart-row__name">{it.name}</a> : <span className="cart-row__name">{it.name}</span>}
              <span className="cart-row__unit">{it.price} {currency} / buc.</span>
            </div>
            <div className="cart-row__qty" aria-label={`Cantitate ${it.name}`}>
              <button type="button" onClick={() => cart.setQuantity(it.productId, it.quantity - 1)} disabled={it.quantity <= 1} aria-label="Scade cantitatea">−</button>
              <input
                type="number"
                min={1}
                max={MAX_QUANTITY}
                value={it.quantity}
                onChange={(e) => cart.setQuantity(it.productId, normalizeQuantity(e.target.value))}
                aria-label="Cantitate"
              />
              <button type="button" onClick={() => cart.setQuantity(it.productId, it.quantity + 1)} disabled={it.quantity >= MAX_QUANTITY} aria-label="Crește cantitatea">+</button>
            </div>
            <strong className="cart-row__total">{it.price * it.quantity} {currency}</strong>
            <button type="button" className="cart-row__remove" onClick={() => cart.remove(it.productId)} aria-label={`Scoate ${it.name} din coș`}>✕</button>
          </li>
        ))}
      </ul>
      </div>


      <form id="cart-form" className="pd-form pd-form--stacked cart-form" onSubmit={handleSubmit}>
        <h2 className="cart-card__title">Date de livrare</h2>
        <div className="pd-form__grid">
          <div className="pd-form__row">
            <label htmlFor="c-name">Nume complet *</label>
            <input id="c-name" type="text" required autoComplete="name" value={contact.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-phone">Telefon *</label>
            <input id="c-phone" type="tel" required autoComplete="tel" value={contact.phone} onChange={(e) => set({ phone: e.target.value })} />
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-email">Email</label>
            <input id="c-email" type="email" autoComplete="email" value={contact.email} onChange={(e) => set({ email: e.target.value })} />
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-bday">Data nașterii *</label>
            <input
              id="c-bday"
              type="text"
              required
              inputMode="numeric"
              autoComplete="bday"
              placeholder="zz.ll.aaaa"
              maxLength={10}
              value={contact.birthDate}
              onChange={(e) => set({ birthDate: maskBirthDate(e.target.value) })}
            />
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-judet">Județ *</label>
            <select id="c-judet" required value={contact.judetId} onChange={(e) => {
              const id = e.target.value;
              const j = judeteList.find((x) => String(x.id) === id);
              set({ judetId: id, judetName: j?.name || "", localitate: "" });
            }}>
              <option value="">Selectează județ</option>
              {judeteList.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
            </select>
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-loc">Localitate *</label>
            <select id="c-loc" required value={contact.localitate} onChange={(e) => set({ localitate: e.target.value })} disabled={!contact.judetId}>
              <option value="">{contact.judetId ? "Selectează localitate" : "Alege județul mai întâi"}</option>
              {/* Localitatea salvata ramane selectabila pana se incarca lista. */}
              {contact.localitate && !localitatiList.includes(contact.localitate) && <option value={contact.localitate}>{contact.localitate}</option>}
              {localitatiList.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div className="pd-form__row pd-form__row--full">
            <label htmlFor="c-strada">Stradă, număr *</label>
            <input id="c-strada" type="text" required autoComplete="street-address" value={contact.strada} onChange={(e) => set({ strada: e.target.value })} placeholder="Strada, număr, bloc, apartament" />
          </div>
          <div className="pd-form__row">
            <label htmlFor="c-postal">Cod poștal *</label>
            <input
              id="c-postal"
              type="text"
              required
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="6 cifre"
              maxLength={6}
              value={contact.postalCode}
              onChange={(e) => set({ postalCode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
            />
          </div>
          <div className="pd-form__row pd-form__row--full">
            <label htmlFor="c-obs">Observații</label>
            <textarea id="c-obs" rows={2} value={observations} onChange={(e) => setObservations(e.target.value)} />
          </div>
        </div>

      </form>
      </div>

      <aside className="cart-summary" aria-label="Sumarul comenzii">
        <div className="cart-totals">
        <h2 className="cart-card__title">Sumarul comenzii</h2>
        <div className="pd-form__line">
          <span>Produse ({totals.units} buc.)</span>
          <span>{totals.productsTotal} {currency}</span>
        </div>
        <div className="pd-form__line">
          <span>{shippingLabel}</span>
          <span>{totals.shipping > 0 ? `${totals.shipping} ${currency}` : "Gratuit"}</span>
        </div>
        {totals.nextTier && (
          <p className="cart-ship-hint">
            {totals.nextTier.cost === 0
              ? <>Mai ai <strong>{totals.nextTier.remaining} {currency}</strong> până la livrare gratuită.</>
              : <>Mai ai <strong>{totals.nextTier.remaining} {currency}</strong> până la transport de {totals.nextTier.cost} {currency}.</>}
          </p>
        )}
        <div className="pd-form__total">
          <span>Total de plată</span>
          <strong>{totals.total} {currency}</strong>
        </div>
        {/* Aceleasi avertismente ca langa „Adaugă în coș”: plata doar online, catre Snep. */}
        <WarningsAbove />
        {errorMsg && <p className="pd-form__error" role="alert">{errorMsg}</p>}
        <button type="submit" form="cart-form" className="pd-form__submit" disabled={submitting}>
          {submitting ? "Se trimite..." : "Plasează comanda"}
        </button>
        <WarningBelow />
        <ul className="cart-trust">
          <li>Livrare prin curier în 3-5 zile lucrătoare</li>
          <li>Produse originale Snep, distribuitor autorizat</li>
        </ul>
        </div>
      </aside>
      </div>
    </section>
  );
}

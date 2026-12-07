"use client";

// Comenzile din panoul distribuitorului, la fel ca in admin: tabel cu aceleasi
// coloane (Comanda, Data + status, Total, Adresa livrare, Comenzi client, Origine)
// si fisa comenzii (produs, detalii client, produse, valoare, statusuri,
// comenzile clientului). Stilurile vin din ./orders.css (copiate din admin).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adresaComenzii } from "@/lib/address";
import { mesajConfirmare, domeniuDinUrl } from "@/lib/wa-confirmare";
import "./orders.css";

export interface PanelOrderItem {
  product_name: string; quantity: number; unit_price?: number; line_total?: number; image_url?: string; page_path?: string; sku?: string;
}
export interface PanelOrder {
  id: number; created_at: string; status: string; customer_name: string; customer_phone: string; customer_email: string;
  address: string; county?: string | null; localitate?: string | null; strada?: string | null; postal_code?: string;
  birth_date?: string; observations?: string; product_name: string; quantity: number; items?: PanelOrderItem[] | null;
  order_value?: number; shipping_cost?: number; order_source?: string | null; distributor_notes?: string;
}

export const STATUSES = ["in procesare", "finalizata", "livrat", "anulata", "retur"];
export const STATUS_LABEL: Record<string, string> = { "in procesare": "Nouă / în lucru", finalizata: "Plătită / confirmată", livrat: "Livrată", anulata: "Anulată", retur: "Retur" };
export const STATUS_COLOR: Record<string, string> = { "in procesare": "#f59e0b", finalizata: "#10b981", livrat: "#059669", anulata: "#6b7280", retur: "#dc2626" };

const wa = (phone: string) => phone.replace(/\D/g, "").replace(/^0/, "40");

function shortDate(s: string): string {
  const d = new Date(s);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function origin(o: PanelOrder): string {
  try { const s = JSON.parse(o.order_source || "{}"); return s.label || "direct"; } catch { return o.order_source || "direct"; }
}

function itemsOf(o: PanelOrder): PanelOrderItem[] {
  return Array.isArray(o.items) && o.items.length ? o.items : [{ product_name: o.product_name, quantity: o.quantity }];
}

function historyStyle(status: string): React.CSSProperties {
  switch (status) {
    case "finalizata": case "livrat": return { color: "#10b981", fontWeight: 600 };
    case "retur": return { color: "#dc2626", fontWeight: 600 };
    case "anulata": return { textDecoration: "line-through" };
    default: return { fontWeight: 500 };
  }
}

/** „Denumire (cod)”: codul Snep in paranteza, cand il stim. */
const label = (i: PanelOrderItem) => (i.sku ? `${i.product_name} (${i.sku})` : i.product_name);

export default function PanelOrders({ storeUrl, senderName }: { storeUrl: string; senderName: string }) {
  const [orders, setOrders] = useState<PanelOrder[] | null>(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/panou/orders", { cache: "no-store" });
    setOrders(r.ok ? await r.json() : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  // /panou?comanda=ID (din emailul de comanda noua) deschide direct fisa comenzii
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("comanda"));
    if (id) { setOpenId(id); window.history.replaceState({}, "", "/panou"); }
  }, []);

  // Escape inchide fisa comenzii
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".panou-notes--cancel")) setOpenId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId]);

  /** Salveaza statusul si/sau observatiile; intoarce eroarea (sau "" daca a mers). */
  const save = async (id: number, patch: { status?: string; notes?: string }): Promise<string> => {
    setErr("");
    const r = await fetch("/api/panou/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return j.error || "Nu am putut salva.";
    setOrders((o) => (o || []).map((x) => (x.id === id ? { ...x, status: j.status ?? x.status, distributor_notes: j.distributor_notes ?? "" } : x)));
    return "";
  };

  // Comenzile aceluiasi client (acelasi telefon sau email), ca in admin.
  const historyOf = useMemo(() => {
    const list = orders || [];
    return (order: PanelOrder): PanelOrder[] => {
      const ids = new Set<number>([order.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const o of list) {
          if (ids.has(o.id)) continue;
          const match = list.some((x) => ids.has(x.id) && (
            (x.customer_phone?.trim() && x.customer_phone.trim() === o.customer_phone?.trim()) ||
            (x.customer_email?.trim() && x.customer_email.trim() === o.customer_email?.trim())
          ));
          if (match) { ids.add(o.id); changed = true; }
        }
      }
      ids.delete(order.id);
      return list.filter((o) => ids.has(o.id)).sort((a, b) => b.id - a.id);
    };
  }, [orders]);

  if (!orders) return <p className="panou__muted">Se încarcă comenzile...</p>;
  if (!orders.length) {
    return (
      <div className="panou__empty">
        <p><strong>Nicio comandă încă.</strong></p>
        <p>Comenzile plasate prin magazinul tău apar aici și îți vin pe email. Trimite linkul din fila „Linkul meu”.</p>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const shown = orders.filter((o) => {
    if (filter && o.status !== filter) return false;
    if (!q) return true;
    const names = itemsOf(o).map((i) => i.product_name).join(" ");
    return `${o.id} ${o.customer_name} ${o.customer_phone} ${o.customer_email} ${o.address} ${names} ${o.observations || ""}`.toLowerCase().includes(q);
  });
  const open = openId ? orders.find((o) => o.id === openId) : null;

  return (
    <>
      <div className="ot-filters">
        <input className="ot-search" placeholder="Caută în comenzi: nume, telefon, produs..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="ot-status-filters">
          <button type="button" className={`ot-sf ${!filter ? "ot-sf--all" : ""}`} onClick={() => setFilter("")}>Toate ({orders.length})</button>
          {STATUSES.map((s) => {
            const c = orders.filter((o) => o.status === s).length;
            if (!c) return null;
            return <button key={s} type="button" className={`ot-sf ${filter === s ? "ot-sf--active" : ""}`} style={filter === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} onClick={() => setFilter(s)}>{STATUS_LABEL[s]} ({c})</button>;
          })}
        </div>
      </div>
      {err && <p className="pd-form__error" role="alert">{err}</p>}

      <div className="ot-wrap">
        <table className="ot">
          <thead>
            <tr>
              <th>Comanda</th>
              <th>Data</th>
              <th>Total</th>
              <th>Adresa livrare</th>
              <th>Comenzi</th>
              <th>Observații</th>
              <th>Origine</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => {
              const a = adresaComenzii(o);
              const history = historyOf(o);
              return (
                <tr key={o.id} className={openId === o.id ? "ot-row--expanded" : ""} onClick={() => setOpenId(o.id)}>
                  <td className="ot-cmd">
                    <strong>#{o.id}</strong>
                    <span>{o.customer_name}</span>
                    <span>{o.customer_phone}</span>
                  </td>
                  <td className="ot-date">
                    <span>{shortDate(o.created_at)}</span>
                    <span className="ot-badge" style={{ background: STATUS_COLOR[o.status] || "#6b7280" }}>{STATUS_LABEL[o.status] || o.status}</span>
                  </td>
                  <td className="ot-total"><strong>{o.order_value || 0} RON</strong></td>
                  <td className="ot-addr">
                    <span>{a.judet}</span>
                    <span>{a.localitate}</span>
                    <span>{a.strada || (a.localitate ? "" : o.address)}</span>
                  </td>
                  <td>
                    {history.length > 0 && (
                      <div className="client-history">
                        {history.map((h) => (
                          <span key={h.id} style={{ ...historyStyle(h.status), cursor: "pointer" }} title={`#${h.id} - ${STATUS_LABEL[h.status] || h.status}`} onClick={(e) => { e.stopPropagation(); setOpenId(h.id); }}>#{h.id}</span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="ot-notes" title={o.distributor_notes || ""}>{o.distributor_notes || <span className="ot-muted">-</span>}</td>
                  <td className="ot-origin">{origin(o)}</td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={7} className="ot-muted" style={{ textAlign: "center", padding: 18 }}>Nicio comandă găsită.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && <OrderSheet storeUrl={storeUrl} senderName={senderName} order={open} history={historyOf(open)} onClose={() => setOpenId(null)} onOpen={setOpenId} onSave={save} />}
    </>
  );
}

function OrderSheet({ storeUrl, senderName, order, history, onClose, onOpen, onSave }: {
  storeUrl: string; senderName: string; order: PanelOrder; history: PanelOrder[]; onClose: () => void; onOpen: (id: number) => void;
  onSave: (id: number, patch: { status?: string; notes?: string }) => Promise<string>;
}) {
  // Observatiile distribuitorului; la „Anulată” se cer intai (de ce se anuleaza).
  const [notes, setNotes] = useState(order.distributor_notes || "");
  const [cancelling, setCancelling] = useState(false);
  const [noteMsg, setNoteMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setNotes(order.distributor_notes || ""); setCancelling(false); setNoteMsg(null); }, [order.id, order.distributor_notes]);

  const run = async (patch: { status?: string; notes?: string }, okText: string) => {
    setBusy(true);
    const e = await onSave(order.id, patch);
    setBusy(false);
    setNoteMsg(e ? { ok: false, text: e } : { ok: true, text: okText });
    return !e;
  };
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const notesChanged = notes.trim() !== (order.distributor_notes || "").trim();
  const pickStatus = (s: string) => {
    if (busy || s === order.status) return;
    if (s === "anulata") {
      setCancelling(true); setNoteMsg(null);
      // motivul se scrie in coloana din dreapta (pe mobil mai jos): il aducem in fata
      setTimeout(() => { notesRef.current?.focus(); notesRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, 0);
      return;
    }
    run({ status: s, ...(notesChanged ? { notes } : {}) }, notesChanged ? "Status și observații salvate." : "Status schimbat.");
  };
  const confirmCancel = async () => {
    if (!notes.trim()) { setNoteMsg({ ok: false, text: "Scrie la observații de ce se anulează comanda." }); return; }
    if (await run({ status: "anulata", notes }, "Comanda a fost anulată.")) setCancelling(false);
  };
  const a = adresaComenzii(order);
  const items = itemsOf(order);
  const first = items[0];
  const created = new Date(order.created_at);
  // Produsul se deschide in magazinul distribuitorului (ana.olivox.ro/...), in pagina noua.
  const productHref = (i: PanelOrderItem) => (i.page_path ? `${storeUrl.replace(/\/$/, "")}${i.page_path}` : "");
  // Mesajul personal, in numele distribuitorului si al magazinului lui (lib/wa-confirmare).
  const waConfirm = mesajConfirmare({
    client: order.customer_name,
    expeditor: senderName,
    domeniu: domeniuDinUrl(storeUrl),
    id: order.id,
    produse: items,
    total: Number(order.order_value) || 0,
  });
  const [copied, setCopied] = useState(false);
  const copyAddress = () => {
    const text = [order.customer_name, order.customer_phone, order.address, order.postal_code].filter(Boolean).join(", ");
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  };

  const statusBtns = (cls: string) => (
    <div className={`admin-status-btns ${cls}`}>
      {STATUSES.map((s) => (
        <button key={s} type="button" className={`admin-status-btn ${order.status === s ? "admin-status-btn--active" : ""}`} style={order.status === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} disabled={busy} onClick={() => pickStatus(s)}>{STATUS_LABEL[s]}</button>
      ))}
    </div>
  );

  return (
    <div className="ot-modal-overlay" onClick={() => { if (!cancelling) onClose(); }}>
      <div className="ot-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Comanda #${order.id}`}>
        <div className="ot-modal__header">
          <h2>Comanda #{order.id} — {order.customer_name} — {created.toLocaleDateString("ro-RO")} {created.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}</h2>
          <div className="ot-modal__header-right">
            {statusBtns("admin-status-btns--header")}
            <button type="button" className="ot-modal__close" onClick={onClose} aria-label="Închide">✕</button>
          </div>
        </div>
        <div className="ot-modal__body">
          <div className="admin-order__grid">
            <div className="admin-order__details">
              <div className="ord-head">
                {first?.image_url && <img className="ord-head__thumb" src={first.image_url} alt="" loading="lazy" decoding="async" />}
                <div className="ord-head__col">
                  {first && productHref(first)
                    ? <a className="ord-head__name" href={productHref(first)} target="_blank" rel="noopener" title="Deschide produsul în magazinul tău">{label(first)}</a>
                    : <span className="ord-head__name">{first ? label(first) : ""}</span>}
                  {items.length > 1 && <div className="ord-head__sku">+ încă {items.length - 1} {items.length - 1 === 1 ? "produs" : "produse"}</div>}
                  <div className="ord-head__row"><h3>Detalii</h3></div>
                </div>
              </div>
              <table><tbody>
                <tr><td>Nume</td><td>{order.customer_name}</td></tr>
                <tr><td>Telefon</td><td><a href={`tel:${order.customer_phone}`}>{order.customer_phone}</a></td></tr>
                {order.customer_email && <tr><td>Email</td><td><a href={`mailto:${order.customer_email}`}>{order.customer_email}</a></td></tr>}
                {order.birth_date && <tr><td>Data nașterii</td><td>{order.birth_date}</td></tr>}
                {a.judet || a.localitate ? (
                  <>
                    <tr><td>Județ</td><td>{a.judet || "-"}</td></tr>
                    <tr><td>Localitate</td><td>{a.localitate || "-"}</td></tr>
                    <tr><td>Adresa</td><td>{a.strada || "-"}</td></tr>
                  </>
                ) : <tr><td>Adresa</td><td>{order.address}</td></tr>}
                {order.postal_code && <tr><td>Cod poștal</td><td>{order.postal_code}</td></tr>}
                <tr><td>Produse ({items.length})</td><td>
                  {items.map((it, i) => (
                    <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0" }}>
                      {it.image_url && <img src={it.image_url} alt="" width={28} height={28} style={{ objectFit: "contain", flexShrink: 0 }} loading="lazy" />}
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {productHref(it) ? <a href={productHref(it)} target="_blank" rel="noopener" title="Deschide produsul în magazinul tău">{label(it)}</a> : label(it)}
                      </span>
                      <span style={{ whiteSpace: "nowrap" }}>{it.unit_price != null ? `${it.quantity} × ${it.unit_price} = ` : `× ${it.quantity} `}{it.line_total != null && <strong>{it.line_total} RON</strong>}</span>
                    </div>
                  ))}
                </td></tr>
                <tr><td>Valoare</td><td><strong style={{ color: "var(--color-accent)" }}>{order.order_value || 0} RON</strong>{order.shipping_cost ? <span style={{ color: "var(--color-text-muted)", fontSize: "0.75rem" }}> (din care {order.shipping_cost} RON transport)</span> : <span style={{ color: "var(--color-text-muted)", fontSize: "0.75rem" }}> (transport gratuit)</span>}</td></tr>
                {order.observations && <tr><td>Obs</td><td style={{ whiteSpace: "pre-line" }}>{order.observations}</td></tr>}
                <tr><td>Origine</td><td>{origin(order)}</td></tr>
              </tbody></table>
              {history.length > 0 && (
                <>
                  <h3>Comenzile clientului</h3>
                  <div className="ot-history-list">
                    {history.map((h) => (
                      <button key={h.id} type="button" className="ot-history-item" style={historyStyle(h.status)} onClick={() => onOpen(h.id)}>
                        #{h.id} — {new Date(h.created_at).toLocaleDateString("ro-RO")} — {itemsOf(h)[0] ? label(itemsOf(h)[0]) : "—"} ({STATUS_LABEL[h.status] || h.status})
                      </button>
                    ))}
                  </div>
                </>
              )}
              {statusBtns("admin-status-btns--mobile")}
            </div>

            <div className="admin-order__images">
              <div className="panou-actions">
                <h3>Contactează clientul</h3>
                <a className="panou-actions__btn panou-actions__btn--wa" href={`https://wa.me/${wa(order.customer_phone)}?text=${encodeURIComponent(waConfirm)}`} target="_blank" rel="noopener">WhatsApp: confirmă comanda</a>
                <a className="panou-actions__btn" href={`tel:${order.customer_phone}`}>📞 Sună: {order.customer_phone}</a>
                {order.customer_email && <a className="panou-actions__btn" href={`mailto:${order.customer_email}?subject=${encodeURIComponent(`Comanda #${order.id}`)}`}>✉ Email: {order.customer_email}</a>}
                <button type="button" className="panou-actions__btn" onClick={copyAddress}>{copied ? "✓ Copiat" : "⧉ Copiază datele de livrare"}</button>
                <h3>{cancelling ? "Anulezi comanda" : "Observații"}</h3>
                <div className={`panou-notes${cancelling ? " panou-notes--cancel" : ""}`}>
                  {cancelling && <p className="panou-notes__hint">Scrie de ce se anulează comanda (de ex. „clientul s-a răzgândit”, „nu răspunde la telefon”), apoi confirmă.</p>}
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={cancelling ? 4 : 3} maxLength={2000} placeholder="Notițele tale despre comandă: ce ai vorbit cu clientul, când revii..." ref={notesRef} />
                  <div className="panou-notes__btns">
                    {cancelling ? (
                      <>
                        <button type="button" className="panou-notes__btn panou-notes__btn--danger" disabled={busy} onClick={confirmCancel}>{busy ? "..." : "Anulează comanda"}</button>
                        <button type="button" className="panou-notes__btn" disabled={busy} onClick={() => { setCancelling(false); setNotes(order.distributor_notes || ""); setNoteMsg(null); }}>Renunță</button>
                      </>
                    ) : (
                      <button type="button" className="panou-notes__btn" disabled={busy || notes.trim() === (order.distributor_notes || "").trim()} onClick={() => run({ notes }, "Observațiile au fost salvate.")}>{busy ? "..." : "Salvează observațiile"}</button>
                    )}
                  </div>
                  {noteMsg && <p className={noteMsg.ok ? "panou__ok" : "pd-form__error"} role="status" style={{ margin: 0, fontSize: "0.82rem" }}>{noteMsg.text}</p>}
                </div>
                <h3>Pașii comenzii</h3>
                <ol className="panou-actions__steps">
                  <li className={order.status !== "in procesare" ? "is-done" : ""}>Confirmă cu clientul produsele, adresa și totalul.</li>
                  <li className={order.status !== "in procesare" ? "is-done" : ""}>Plasează comanda în contul tău mySnep și trimite-i clientului linkul de plată.</li>
                  <li className={["finalizata", "livrat"].includes(order.status) ? "is-done" : ""}>După plată, treci comanda pe „Plătită / confirmată”.</li>
                  <li className={order.status === "livrat" ? "is-done" : ""}>Când coletul a ajuns, treci comanda pe „Livrată”.</li>
                </ol>
                <a className="panou-actions__link" href="/instructiuni-distribuitor#comanda" target="_blank" rel="noopener">Instrucțiunile complete pentru comenzi →</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

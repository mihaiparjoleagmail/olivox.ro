"use client";

// Comenzile din panoul distribuitorului, la fel ca in admin: tabel cu aceleasi
// coloane (Comanda, Data + status, Total, Adresa livrare, Comenzi client, Origine)
// si fisa comenzii (produs, detalii client, produse, valoare, statusuri,
// comenzile clientului). Stilurile vin din ./orders.css (copiate din admin).

import { useCallback, useEffect, useMemo, useState } from "react";
import { adresaComenzii } from "@/lib/address";
import "./orders.css";

export interface PanelOrderItem {
  product_name: string; quantity: number; unit_price?: number; line_total?: number; image_url?: string; page_path?: string; sku?: string;
}
export interface PanelOrder {
  id: number; created_at: string; status: string; customer_name: string; customer_phone: string; customer_email: string;
  address: string; county?: string | null; localitate?: string | null; strada?: string | null; postal_code?: string;
  birth_date?: string; observations?: string; product_name: string; quantity: number; items?: PanelOrderItem[] | null;
  order_value?: number; shipping_cost?: number; order_source?: string | null;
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

export default function PanelOrders({ storeUrl }: { storeUrl: string }) {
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
    if (id) setOpenId(id);
  }, []);

  // Escape inchide fisa comenzii
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId]);

  const setStatus = async (id: number, status: string) => {
    setErr("");
    const r = await fetch("/api/panou/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error || "Nu am putut schimba statusul."); return; }
    setOrders((o) => (o || []).map((x) => (x.id === id ? { ...x, status } : x)));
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
        <p>Comenzile plasate prin magazinul tău (sau în 30 de zile după ce cineva l-a deschis) apar aici și îți vin pe email. Trimite linkul din fila „Linkul meu”.</p>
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
                  <td className="ot-origin">{origin(o)}</td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={6} className="ot-muted" style={{ textAlign: "center", padding: 18 }}>Nicio comandă găsită.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && <OrderSheet storeUrl={storeUrl} order={open} history={historyOf(open)} onClose={() => setOpenId(null)} onOpen={setOpenId} onStatus={setStatus} />}
    </>
  );
}

function OrderSheet({ storeUrl, order, history, onClose, onOpen, onStatus }: {
  storeUrl: string; order: PanelOrder; history: PanelOrder[]; onClose: () => void; onOpen: (id: number) => void; onStatus: (id: number, s: string) => void;
}) {
  const a = adresaComenzii(order);
  const items = itemsOf(order);
  const first = items[0];
  const created = new Date(order.created_at);
  const firstName = order.customer_name.split(" ")[0] || order.customer_name;
  const lines = items.map((i) => `${label(i)} × ${i.quantity}`).join(", ");
  // Produsul se deschide in magazinul distribuitorului (ana.olivox.ro/...), in pagina noua.
  const productHref = (i: PanelOrderItem) => (i.page_path ? `${storeUrl.replace(/\/$/, "")}${i.page_path}` : "");
  const waConfirm = `Bună ziua, ${firstName}! Vă mulțumesc pentru comanda #${order.id}: ${lines}. Total ${order.order_value || 0} lei cu transportul, livrare la ${order.address}. Vă trimit imediat linkul de plată cu cardul, direct către Snep. E corect?`;
  const [copied, setCopied] = useState(false);
  const copyAddress = () => {
    const text = [order.customer_name, order.customer_phone, order.address, order.postal_code].filter(Boolean).join(", ");
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  };

  const statusBtns = (cls: string) => (
    <div className={`admin-status-btns ${cls}`}>
      {STATUSES.map((s) => (
        <button key={s} type="button" className={`admin-status-btn ${order.status === s ? "admin-status-btn--active" : ""}`} style={order.status === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} onClick={() => onStatus(order.id, s)}>{STATUS_LABEL[s]}</button>
      ))}
    </div>
  );

  return (
    <div className="ot-modal-overlay" onClick={onClose}>
      <div className="ot-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Comanda #${order.id}`}>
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

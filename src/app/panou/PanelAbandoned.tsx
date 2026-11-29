"use client";

// Coșuri abandonate în magazinul distribuitorului — aceeași formă și aceleași
// acțiuni ca în admin (De sunat / Rezolvate / Toate, Marchează rezolvat,
// Vezi coșul abandonat, Date tehnice, Deschide pagina, Șterge).

import { useCallback, useEffect, useRef, useState } from "react";
import { paginaProdusHref } from "@/lib/cart-links";
import "./orders.css";

interface Cart {
  id: number; session_id: string; created_at: string; last_seen_at: string; resolved_at: string | null;
  customer_name: string | null; customer_phone: string | null; customer_email: string | null; address: string | null;
  product_name: string | null; user_agent: string | null; url: string | null;
  snapshot: Record<string, unknown> | null; admin_link: string;
}

function shortDate(s: string): string {
  const d = new Date(s);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "acum";
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.round(hours / 24)} zile`;
}

export default function PanelAbandoned({ storeUrl, onCount }: { storeUrl: string; onCount?: (n: number) => void }) {
  const [rows, setRows] = useState<Cart[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"open" | "resolved" | "all">("open");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/panou/abandoned", { cache: "no-store" });
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data)) {
        setRows(data);
        onCountRef.current?.(data.filter((f: Cart) => !f.resolved_at).length);
      }
    }
    setLoading(false);
  }, []);
  useEffect(() => { fetchRows(); }, [fetchRows]);

  const call = async (method: "PATCH" | "DELETE", body: Record<string, unknown>) => {
    setErr("");
    const r = await fetch("/api/panou/abandoned", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) setErr((await r.json().catch(() => ({}))).error || "Nu s-a putut salva.");
    fetchRows();
  };
  const toggleResolved = (id: number, currentlyResolved: boolean) => call("PATCH", { id, resolved: !currentlyResolved });
  const deleteRow = (id: number) => { if (confirm("Ștergi înregistrarea permanent?")) call("DELETE", { id }); };

  const filtered = rows.filter((f) => statusFilter === "all" || (statusFilter === "open" ? !f.resolved_at : !!f.resolved_at));
  const base = storeUrl.replace(/\/$/, "");

  return (
    <div>
      <p className="panou__muted" style={{ marginTop: 0 }}>
        Clienți care au pus produse în coș în magazinul tău și n-au trimis comanda. Sună-i sau scrie-le: de multe ori au avut doar o întrebare.
      </p>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className={`ot-sf ${statusFilter === "open" ? "ot-sf--active" : ""}`} style={statusFilter === "open" ? { background: "#f59e0b", color: "#fff" } : {}} onClick={() => setStatusFilter("open")}>De sunat</button>
        <button type="button" className={`ot-sf ${statusFilter === "resolved" ? "ot-sf--active" : ""}`} style={statusFilter === "resolved" ? { background: "#10b981", color: "#fff" } : {}} onClick={() => setStatusFilter("resolved")}>Rezolvate</button>
        <button type="button" className={`ot-sf ${statusFilter === "all" ? "ot-sf--active" : ""}`} style={statusFilter === "all" ? { background: "#374151", color: "#fff" } : {}} onClick={() => setStatusFilter("all")}>Toate</button>
        <div style={{ marginLeft: "auto" }}>
          <button type="button" className="admin-inline-btn admin-inline-btn--text" onClick={fetchRows} style={{ fontSize: "0.8rem" }}>Reîncarcă</button>
        </div>
      </div>
      {err && <p className="pd-form__error" role="alert">{err}</p>}

      {loading ? <p className="panou__muted">Se încarcă...</p> : filtered.length === 0 ? (
        <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", padding: 20, textAlign: "center" }}>Niciun coș abandonat în această categorie.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filtered.map((f) => {
            const isOpen = expandedId === f.id;
            const pagina = paginaProdusHref(f);
            return (
              <div key={f.id} style={{ border: `1px solid ${f.resolved_at ? "var(--color-border)" : "#fde68a"}`, borderRadius: 8, padding: 12, background: f.resolved_at ? "var(--color-surface)" : "#fffbeb" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <strong style={{ fontSize: "0.9rem" }}>#{f.id}</strong>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>Ultima activitate: {timeAgo(f.last_seen_at)}</span>
                  {f.resolved_at && <span style={{ fontSize: "0.72rem", color: "#10b981" }}>✓ Rezolvat {shortDate(f.resolved_at)}</span>}
                  <span style={{ marginLeft: "auto", fontSize: "0.8rem", fontWeight: 600 }}>{f.customer_name || "(fără nume)"}</span>
                </div>

                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: "0.82rem", color: "var(--color-text)", marginBottom: 6 }}>
                  {f.customer_phone && <a href={`tel:${f.customer_phone}`} style={{ color: "#2563eb", textDecoration: "none" }}>{f.customer_phone}</a>}
                  {f.customer_phone && <a href={`https://wa.me/${f.customer_phone.replace(/\D/g, "").replace(/^0/, "40")}`} target="_blank" rel="noopener" style={{ color: "#16a34a", textDecoration: "none" }}>WhatsApp</a>}
                  {f.customer_email && <a href={`mailto:${f.customer_email}`} style={{ color: "#2563eb", textDecoration: "none" }}>{f.customer_email}</a>}
                  {f.product_name && <span style={{ color: "var(--color-text-muted)" }}>{f.product_name}</span>}
                </div>

                {f.address && <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginBottom: 8 }}>{f.address}</div>}

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {!f.resolved_at && <button type="button" className="admin-add-btn" onClick={() => toggleResolved(f.id, false)} style={{ background: "#10b981", padding: "4px 10px", fontSize: "0.75rem" }}>Marchează rezolvat</button>}
                  {f.resolved_at && <button type="button" className="admin-inline-btn admin-inline-btn--text" onClick={() => toggleResolved(f.id, true)} style={{ fontSize: "0.75rem" }}>Redeschide</button>}
                  <a className="admin-add-btn" href={f.admin_link} target="_blank" rel="noopener" style={{ padding: "4px 10px", fontSize: "0.75rem", textDecoration: "none" }}>Vezi coșul abandonat</a>
                  <button type="button" className="admin-inline-btn admin-inline-btn--text" onClick={() => setExpandedId(isOpen ? null : f.id)} style={{ fontSize: "0.75rem" }}>{isOpen ? "Ascunde datele tehnice" : "Date tehnice"}</button>
                  {pagina && <a className="admin-inline-btn admin-inline-btn--text" href={`${base}${pagina}`} target="_blank" rel="noopener" title="Pagina produsului în magazinul tău, fără date precompletate" style={{ fontSize: "0.75rem", textDecoration: "none", display: "inline-flex", alignItems: "center", padding: "0 8px", color: "inherit" }}>Deschide pagina</a>}
                  <button type="button" className="admin-inline-btn admin-inline-btn--text" onClick={() => deleteRow(f.id)} style={{ color: "#dc2626", fontSize: "0.75rem", marginLeft: "auto" }}>Șterge</button>
                </div>

                {isOpen && (
                  <div style={{ marginTop: 10, fontSize: "0.78rem", color: "var(--color-text)", display: "grid", gap: 6 }}>
                    <div><strong>Creat:</strong> {shortDate(f.created_at)}</div>
                    <div><strong>Sesiune:</strong> <code style={{ fontSize: "0.7rem" }}>{f.session_id}</code></div>
                    {f.user_agent && <div style={{ color: "var(--color-text-muted)", fontSize: "0.72rem" }}><strong>UA:</strong> {f.user_agent}</div>}
                    {f.snapshot && (
                      <details>
                        <summary style={{ cursor: "pointer", color: "var(--color-text-muted)" }}>Snapshot (JSON)</summary>
                        <pre style={{ background: "#0f172a", color: "#e2e8f0", padding: 10, borderRadius: 4, fontSize: "0.7rem", overflow: "auto", maxHeight: 300 }}>{JSON.stringify(f.snapshot, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

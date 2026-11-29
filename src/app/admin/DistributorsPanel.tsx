"use client";

// Admin -> Distribuitori: cererile „Devino distribuitor”, aprobare cu adresa
// magazinului (ana.olivox.ro), codul Snep si sponsorul (sub cine e).
// Arborele e doar evidenta — site-ul nu calculeaza comisioane.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { slugify, type Distributor, type DistributorStatus } from "@/lib/distributors";

const STATUS_LABEL: Record<DistributorStatus, string> = { pending: "De aprobat", approved: "Aprobat", rejected: "Respins" };
const STATUS_COLOR: Record<DistributorStatus, string> = { pending: "#f59e0b", approved: "#10b981", rejected: "#9ca3af" };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

interface Draft { name: string; phone: string; email: string; slug: string; snep_code: string; sponsor_id: string; notes: string; display_name: string; whatsapp: string; bio: string; photo_url: string }

export default function DistributorsPanel({ auth, onCountUpdate, focusId }: { auth: string; onCountUpdate: (n: number) => void; focusId?: number | null }) {
  const [rows, setRows] = useState<Distributor[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [filter, setFilter] = useState<DistributorStatus | "all" | "tree">("pending");
  const [openId, setOpenId] = useState<number | null>(focusId ?? null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ id: number; text: string; ok: boolean } | null>(null);
  const onCount = useRef(onCountUpdate);
  onCount.current = onCountUpdate;

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/admin/distributors", { headers: { Authorization: auth } });
    const j = await r.json().catch(() => null);
    if (r.status === 503 && j?.error === "missing_table") { setMissingTable(true); setRows([]); }
    else if (Array.isArray(j)) { setMissingTable(false); setRows(j); onCount.current(j.filter((d: Distributor) => d.status === "pending").length); }
    setLoading(false);
  }, [auth]);

  useEffect(() => { load(); }, [load]);

  const byId = useMemo(() => new Map(rows.map((d) => [d.id, d])), [rows]);
  const children = useMemo(() => {
    const m = new Map<number | null, Distributor[]>();
    for (const d of rows) {
      if (d.status !== "approved") continue;
      const k = d.sponsor_id && byId.get(d.sponsor_id)?.status === "approved" ? d.sponsor_id : null;
      m.set(k, [...(m.get(k) || []), d]);
    }
    return m;
  }, [rows, byId]);

  // daca venim din email (?d=id), deschidem cererea indiferent de filtru
  useEffect(() => {
    if (!focusId || !rows.length) return;
    const d = byId.get(focusId);
    if (d) { setFilter(d.status); open(d); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, rows.length]);

  function open(d: Distributor) {
    setOpenId(d.id);
    setMsg(null);
    setDraft({
      name: d.name, phone: d.phone, email: d.email,
      slug: d.slug || slugify(d.name.split(" ")[0] || d.name),
      snep_code: d.snep_code || "", sponsor_id: d.sponsor_id ? String(d.sponsor_id) : "", notes: d.notes || "",
      display_name: d.display_name || "", whatsapp: d.whatsapp || "", bio: d.bio || "", photo_url: d.photo_url || "",
    });
  }

  async function save(d: Distributor, status?: DistributorStatus) {
    if (!draft) return;
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/admin/distributors", {
      method: "PATCH",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id, ...draft, sponsor_id: draft.sponsor_id || null, ...(status ? { status } : {}) }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ id: d.id, text: j.error || "Eroare la salvare.", ok: false }); return; }
    const welcome = j.welcome === "sent" ? ` Emailul de bun venit a plecat la ${d.email}.` : j.welcome ? ` ${j.welcome}` : "";
    setMsg({ id: d.id, text: (status === "approved" ? "Aprobat." : status === "rejected" ? "Respins." : "Salvat.") + welcome, ok: !j.welcome || j.welcome === "sent" });
    await load();
  }

  async function sendLogin(d: Distributor) {
    setBusy(true);
    const r = await fetch("/api/admin/distributors", {
      method: "PATCH",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id, action: "send_login" }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg({ id: d.id, text: r.ok ? `Linkul de acces în panou a plecat la ${d.email}.` : j.error || "Eroare.", ok: r.ok });
  }

  // Link de acces in panou (o folosire, 7 zile): generat la cerere, copiat in clipboard.
  const [loginLink, setLoginLink] = useState<{ id: number; url: string; copied: boolean } | null>(null);
  async function copyLoginLink(d: Distributor) {
    setBusy(true);
    const r = await fetch("/api/admin/distributors", {
      method: "PATCH",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id, action: "login_link" }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || !j.url) { setMsg({ id: d.id, text: j.error || "Eroare.", ok: false }); return; }
    let copied = false;
    try { await navigator.clipboard.writeText(j.url); copied = true; } catch {}
    setLoginLink({ id: d.id, url: j.url, copied });
    setMsg(null);
  }

  async function uploadPhoto(file: File) {
    if (!draft) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/upload", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok && j.url) setDraft((cur) => (cur ? { ...cur, photo_url: j.url } : cur));
    else setMsg({ id: openId ?? 0, text: j.error || "Poza nu s-a încărcat.", ok: false });
  }
  const [photoOver, setPhotoOver] = useState(false);
  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setMsg({ id: openId ?? 0, text: "Alege o imagine (JPG, PNG sau WEBP).", ok: false }); return; }
    uploadPhoto(file);
  };

  async function remove(d: Distributor) {
    if (!confirm(`Ștergi definitiv cererea lui ${d.name}? Nu se poate anula.`)) return;
    await fetch("/api/admin/distributors", { method: "DELETE", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) });
    setOpenId(null);
    load();
  }

  const shown = filter === "all" || filter === "tree" ? rows : rows.filter((d) => d.status === filter);
  const approved = rows.filter((d) => d.status === "approved");
  const count = (s: DistributorStatus) => rows.filter((d) => d.status === s).length;

  const inp: React.CSSProperties = { width: "100%", padding: "6px 8px", border: "1px solid var(--color-border)", borderRadius: 4, fontSize: "0.85rem", boxSizing: "border-box" };
  const lbl: React.CSSProperties = { display: "grid", gap: 4, fontSize: "0.75rem", color: "var(--color-text-muted)" };

  function Tree({ parent, depth }: { parent: number | null; depth: number }) {
    const list = children.get(parent) || [];
    if (!list.length) return null;
    return (
      <ul style={{ listStyle: "none", margin: 0, paddingLeft: depth ? 22 : 0, borderLeft: depth ? "2px solid var(--color-border)" : "none" }}>
        {list.map((d) => (
          <li key={d.id} style={{ padding: "6px 0 6px 8px" }}>
            <strong>{d.name}</strong>{" "}
            {d.slug && <a href={`https://${d.slug}.olivox.ro`} target="_blank" rel="noopener" style={{ fontSize: "0.8rem", color: "#2563eb" }}>{d.slug}.olivox.ro</a>}
            {d.snep_code && <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}> · Snep {d.snep_code}</span>}
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}> · {(children.get(d.id) || []).length} în echipă</span>
            <Tree parent={d.id} depth={depth + 1} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        {(["pending", "approved", "rejected"] as DistributorStatus[]).map((s) => (
          <button key={s} className={`ot-sf ${filter === s ? "ot-sf--active" : ""}`} style={filter === s ? { background: STATUS_COLOR[s], color: "#fff" } : {}} onClick={() => setFilter(s)}>
            {STATUS_LABEL[s]} ({count(s)})
          </button>
        ))}
        <button className={`ot-sf ${filter === "all" ? "ot-sf--active" : ""}`} style={filter === "all" ? { background: "#374151", color: "#fff" } : {}} onClick={() => setFilter("all")}>Toate</button>
        <button className={`ot-sf ${filter === "tree" ? "ot-sf--active" : ""}`} style={filter === "tree" ? { background: "#2f4a36", color: "#fff" } : {}} onClick={() => setFilter("tree")}>Echipa (arbore)</button>
        <a href="/devino-distribuitor" target="_blank" rel="noopener" className="admin-inline-btn admin-inline-btn--text" style={{ marginLeft: "auto", fontSize: "0.8rem" }}>Pagina de înscriere ↗</a>
        <button className="admin-inline-btn admin-inline-btn--text" onClick={load} style={{ fontSize: "0.8rem" }}>Reîncarcă</button>
      </div>

      {missingTable && (
        <div style={{ border: "1px solid #fca5a5", background: "#fef2f2", color: "#991b1b", padding: 12, borderRadius: 8, fontSize: "0.85rem", marginBottom: 16 }}>
          Tabelul <code>distributors</code> nu există încă. Rulează <code>scripts/sql/distributors.sql</code> în Supabase → SQL Editor.
          Până atunci cererile vin doar pe email.
        </div>
      )}

      {loading ? <p>Se încarcă...</p> : filter === "tree" ? (
        <div style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: 8, padding: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Tu (olivox.ro) · {(children.get(null) || []).length} direct sub tine · {approved.length} în total</div>
          {approved.length ? <Tree parent={null} depth={1} /> : <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>Niciun distribuitor aprobat încă.</p>}
        </div>
      ) : shown.length === 0 ? (
        <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", padding: 20, textAlign: "center" }}>Nicio cerere în această categorie.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.map((d) => {
            const isOpen = openId === d.id && draft;
            const sponsor = d.sponsor_id ? byId.get(d.sponsor_id) : null;
            return (
              <div key={d.id} style={{ border: `1px solid ${d.status === "pending" ? "#fde68a" : "var(--color-border)"}`, background: d.status === "pending" ? "#fffbeb" : "var(--color-surface)", borderRadius: 8, padding: 12 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong>#{d.id} {d.name}</strong>
                  <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "#fff", background: STATUS_COLOR[d.status], borderRadius: 10, padding: "2px 8px" }}>{STATUS_LABEL[d.status]}</span>
                  <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>{fmt(d.created_at)}</span>
                  {d.slug && d.status === "approved" && <a href={`https://${d.slug}.olivox.ro`} target="_blank" rel="noopener" style={{ fontSize: "0.8rem", color: "#2563eb", marginLeft: "auto" }}>{d.slug}.olivox.ro</a>}
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: "0.82rem", marginTop: 6 }}>
                  <a href={`tel:${d.phone}`} style={{ color: "#2563eb", textDecoration: "none" }}>{d.phone}</a>
                  <a href={`https://wa.me/${d.phone.replace(/\D/g, "").replace(/^0/, "40")}`} target="_blank" rel="noopener" style={{ color: "#16a34a", textDecoration: "none" }}>WhatsApp</a>
                  <a href={`mailto:${d.email}`} style={{ color: "#2563eb", textDecoration: "none" }}>{d.email}</a>
                  <span style={{ color: "var(--color-text-muted)" }}>Sponsor: {sponsor ? sponsor.name : "tu"}</span>
                  {d.snep_code && <span style={{ color: "var(--color-text-muted)" }}>Cod Snep: {d.snep_code}</span>}
                  {d.source && <span style={{ color: "var(--color-text-muted)" }}>Sursa: {d.source}</span>}
                </div>
                {d.notes && !isOpen && <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: 6 }}>📝 {d.notes}</div>}

                {!isOpen ? (
                  <div style={{ marginTop: 8 }}>
                    <button className="admin-add-btn" style={{ padding: "4px 12px", fontSize: "0.78rem" }} onClick={() => open(d)}>
                      {d.status === "pending" ? "Analizează / aprobă" : "Editează"}
                    </button>
                  </div>
                ) : (
                  <div style={{ marginTop: 12, display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
                    <label style={lbl}>Nume<input style={inp} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
                    <label style={lbl}>Telefon<input style={inp} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></label>
                    <label style={lbl}>Email<input style={inp} value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></label>
                    <label style={lbl}>
                      Adresa magazinului *
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input style={inp} value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
                        <span style={{ fontSize: "0.8rem", whiteSpace: "nowrap" }}>.olivox.ro</span>
                      </span>
                    </label>
                    <label style={lbl}>Cod distribuitor Snep<input style={inp} value={draft.snep_code} onChange={(e) => setDraft({ ...draft, snep_code: e.target.value })} /></label>
                    <label style={lbl}>
                      Sub cine e (sponsor)
                      <select style={inp} value={draft.sponsor_id} onChange={(e) => setDraft({ ...draft, sponsor_id: e.target.value })}>
                        <option value="">Direct sub tine</option>
                        {approved.filter((a) => a.id !== d.id).map((a) => <option key={a.id} value={a.id}>{a.name}{a.slug ? ` (${a.slug})` : ""}</option>)}
                      </select>
                    </label>
                    <div style={{ gridColumn: "1 / -1", fontSize: "0.78rem", fontWeight: 700, color: "var(--color-primary)", marginTop: 4 }}>Profilul magazinului (îl poate edita și distribuitorul din panou)</div>
                    <label style={lbl}>Nume afișat în magazin<input style={inp} placeholder={draft.name} value={draft.display_name} onChange={(e) => setDraft({ ...draft, display_name: e.target.value })} /></label>
                    <label style={lbl}>WhatsApp / telefon pentru clienți<input style={inp} placeholder={draft.phone} value={draft.whatsapp} onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })} /></label>
                    <div style={lbl}>
                      Poză
                      <label
                        onDragOver={(e) => { e.preventDefault(); setPhotoOver(true); }}
                        onDragLeave={() => setPhotoOver(false)}
                        onDrop={(e) => { e.preventDefault(); setPhotoOver(false); pickPhoto(e.dataTransfer.files?.[0]); }}
                        style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 10px", border: `2px dashed ${photoOver ? "var(--color-accent)" : "var(--color-border)"}`, borderRadius: 6, background: photoOver ? "var(--color-bg)" : "transparent", cursor: "pointer", fontWeight: 400 }}
                      >
                        {draft.photo_url
                          ? <img src={draft.photo_url} alt="" style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                          : <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: "50%", background: "#b8873a", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>★</span>}
                        <span style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", flex: 1 }}>
                          {busy ? "Se încarcă..." : draft.photo_url ? "Trage aici altă poză sau apasă ca s-o schimbi" : "Trage poza aici sau apasă ca s-o alegi"}
                        </span>
                        <input type="file" accept="image/*" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                        {draft.photo_url && <button type="button" className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.72rem" }} onClick={(e) => { e.preventDefault(); setDraft({ ...draft, photo_url: "" }); }}>scoate</button>}
                      </label>
                    </div>
                    <label style={{ ...lbl, gridColumn: "1 / -1" }}>Câteva cuvinte despre distribuitor (apar în magazin)<textarea style={{ ...inp, minHeight: 56 }} maxLength={400} value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} /></label>
                    <label style={{ ...lbl, gridColumn: "1 / -1" }}>Note interne<textarea style={{ ...inp, minHeight: 56 }} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
                    <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      {d.status !== "approved" && <button disabled={busy} className="admin-add-btn" style={{ background: "#10b981", padding: "6px 14px", fontSize: "0.8rem" }} onClick={() => save(d, "approved")}>✓ Aprobă</button>}
                      <button disabled={busy} className="admin-add-btn" style={{ padding: "6px 14px", fontSize: "0.8rem" }} onClick={() => save(d)}>Salvează</button>
                      {d.status === "approved" && <button disabled={busy} className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.8rem" }} onClick={() => sendLogin(d)}>✉ Trimite link de acces în panou</button>}
                      {d.status === "approved" && <button disabled={busy} type="button" className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.95rem", lineHeight: 1 }} title="Copiază linkul de acces în panou (merge o singură dată, 7 zile)" aria-label="Copiază linkul de acces în panou" onClick={() => copyLoginLink(d)}>⧉</button>}
                      {d.status !== "rejected" && <button disabled={busy} className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.8rem" }} onClick={() => save(d, "rejected")}>Respinge</button>}
                      {d.status !== "pending" && <button disabled={busy} className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.8rem" }} onClick={() => save(d, "pending")}>Înapoi la „De aprobat”</button>}
                      <button className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.8rem" }} onClick={() => { setOpenId(null); setDraft(null); }}>Închide</button>
                      <button className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.8rem", color: "#dc2626", marginLeft: "auto" }} onClick={() => remove(d)}>Șterge</button>
                    </div>
                    {loginLink?.id === d.id && (
                      <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: "0.8rem" }}>
                        <input readOnly value={loginLink.url} onFocus={(e) => e.target.select()} style={{ ...inp, width: "auto", flex: "1 1 320px", fontFamily: "monospace", fontSize: "0.75rem" }} />
                        <button type="button" className="admin-inline-btn admin-inline-btn--text" style={{ fontSize: "0.95rem" }} title="Copiază" onClick={() => { navigator.clipboard.writeText(loginLink.url).then(() => setLoginLink({ ...loginLink, copied: true })).catch(() => {}); }}>⧉</button>
                        <span style={{ color: loginLink.copied ? "#059669" : "var(--color-text-muted)" }}>{loginLink.copied ? "Copiat. " : ""}Linkul merge o singură dată, 7 zile. Nu-l deschide tu, că se consumă.</span>
                      </div>
                    )}
                    {msg?.id === d.id && <div style={{ gridColumn: "1 / -1", fontSize: "0.82rem", color: msg.ok ? "#059669" : "#dc2626" }}>{msg.text}</div>}
                    {d.consent_at && <div style={{ gridColumn: "1 / -1", fontSize: "0.72rem", color: "var(--color-text-muted)" }}>Acord GDPR dat la {fmt(d.consent_at)}{d.approved_at ? ` · aprobat la ${fmt(d.approved_at)}` : ""}</div>}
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

"use client";

// Statisticile distribuitorului: vanzarile din magazinul lui in luna curenta,
// luna trecuta si anul curent, plus fiecare luna din an. Se calculeaza din
// comenzile lui (aceleasi ca in fila Comenzi). Anulatele si retururile nu intra
// la vanzari; le aratam separat.

import { useEffect, useState } from "react";
import type { PanelOrder } from "./PanelOrders";
import "./orders.css";

const MONTHS = ["Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie", "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie"];
const LOST = new Set(["anulata", "retur"]);
const PAID = new Set(["finalizata", "livrat"]);

type Totals = { orders: number; value: number; products: number; paid: number; paidValue: number; lost: number };

function sum(list: PanelOrder[]): Totals {
  const t: Totals = { orders: 0, value: 0, products: 0, paid: 0, paidValue: 0, lost: 0 };
  for (const o of list) {
    if (LOST.has(o.status)) { t.lost++; continue; }
    const value = Number(o.order_value) || 0;
    t.orders++;
    t.value += value;
    t.products += Math.max(0, value - (Number(o.shipping_cost) || 0));
    if (PAID.has(o.status)) { t.paid++; t.paidValue += value; }
  }
  return t;
}

const lei = (n: number) => `${Math.round(n).toLocaleString("ro-RO")} lei`;

export default function PanelStats() {
  const [orders, setOrders] = useState<PanelOrder[] | null>(null);
  useEffect(() => {
    fetch("/api/panou/orders", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then((d) => setOrders(Array.isArray(d) ? d : [])).catch(() => setOrders([]));
  }, []);
  if (!orders) return <p className="panou__muted">Se încarcă statisticile...</p>;

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const prev = new Date(y, m - 1, 1);
  const inMonth = (year: number, month: number) => orders.filter((o) => { const d = new Date(o.created_at); return d.getFullYear() === year && d.getMonth() === month; });
  const cards: { title: string; sub: string; t: Totals }[] = [
    { title: "Luna curentă", sub: `${MONTHS[m]} ${y}`, t: sum(inMonth(y, m)) },
    { title: "Luna trecută", sub: `${MONTHS[prev.getMonth()]} ${prev.getFullYear()}`, t: sum(inMonth(prev.getFullYear(), prev.getMonth())) },
    { title: "Anul curent", sub: m === 0 ? `ianuarie ${y}` : `ianuarie – ${MONTHS[m].toLowerCase()} ${y}`, t: sum(orders.filter((o) => new Date(o.created_at).getFullYear() === y)) },
  ];
  const months = Array.from({ length: m + 1 }, (_, i) => m - i).map((i) => ({ i, t: sum(inMonth(y, i)) }));
  const max = Math.max(1, ...months.map((x) => x.t.value));

  return (
    <div className="pst">
      <div className="pst__cards">
        {cards.map((c) => (
          <article key={c.title} className="pst__card">
            <h3>{c.title}</h3>
            <p className="pst__sub">{c.sub}</p>
            <p className="pst__value">{lei(c.t.value)}</p>
            <p className="pst__line"><strong>{c.t.orders}</strong> {c.t.orders === 1 ? "comandă" : "comenzi"} · produse {lei(c.t.products)}</p>
            <p className="pst__line pst__line--ok">Plătite / livrate: <strong>{c.t.paid}</strong> · {lei(c.t.paidValue)}</p>
            {c.t.lost > 0 && <p className="pst__line pst__line--lost">Anulate / retur: {c.t.lost}</p>}
          </article>
        ))}
      </div>

      <h3 className="pst__title">Pe luni, {y}</h3>
      <div className="ot-wrap">
        <table className="ot pst__table">
          <thead>
            <tr><th>Luna</th><th>Comenzi</th><th>Valoare</th><th>Produse (fără transport)</th><th>Plătite / livrate</th><th>Anulate / retur</th><th aria-hidden="true"></th></tr>
          </thead>
          <tbody>
            {months.map(({ i, t }) => (
              <tr key={i} className={i === m ? "ot-row--expanded" : ""}>
                <td><strong>{MONTHS[i]}</strong></td>
                <td>{t.orders}</td>
                <td><strong>{lei(t.value)}</strong></td>
                <td>{lei(t.products)}</td>
                <td>{t.paid} · {lei(t.paidValue)}</td>
                <td>{t.lost || "-"}</td>
                <td className="pst__barcell"><span className="pst__bar" style={{ width: `${(t.value / max) * 100}%` }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="panou__muted pst__note">
        Valoarea include transportul și toate comenzile, cu excepția celor anulate sau returnate. Comisioanele le calculează Snep, după planul oficial; aici vezi doar vânzările din magazinul tău.
      </p>
    </div>
  );
}

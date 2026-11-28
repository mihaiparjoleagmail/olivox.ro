"use client";

// Pe pagina de produs: cantitate + „Adaugă în coș”. Datele de contact si
// livrare se completeaza o singura data, pe /cos, pentru tot cosul. Avertismentele
// de plata (deasupra si sub buton) sunt aceleasi ca pe /cos — vezi
// @/components/OrderWarnings.

import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { type ShippingTier } from "@/lib/shipping";
import { displayPrice, lineTotal } from "@/lib/price";
import { computeCartTotals, MAX_QUANTITY, normalizeQuantity } from "@/lib/cart";
import { useCart } from "@/components/CartProvider";
import { WarningsAbove, WarningBelow } from "@/components/OrderWarnings";

export interface OrderFormProduct {
  id: number;
  name: string;
  slug: string;
  price: number;
  currency: string;
  inStock: boolean;
  /** Imaginea din cos. */
  image?: string;
  /** /produse/<categorie>/<produs> — click din cos duce inapoi aici. */
  pagePath?: string;
}

export default function OrderForm({
  product,
  shippingCost = 0,
  shippingTiers = [],
  shippingLabel = "Curier",
}: {
  product: OrderFormProduct;
  /** Cost de livrare folosit cand nu se potriveste nicio plaja. */
  shippingCost?: number;
  /** Plaje de transport in functie de valoarea produselor, din Admin -> Setari. */
  shippingTiers?: ShippingTier[];
  /** Eticheta liniei de transport, din Admin -> Setari. */
  shippingLabel?: string;
}) {
  const cart = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState<{ quantity: number } | null>(null);

  const currency = product.currency;
  const inStock = product.inStock;
  const unit = displayPrice(product.price);
  const productsTotal = lineTotal(product.price, quantity);
  const inCart = cart.items.find((it) => it.productId === product.id);

  // Transportul se plateste o data pe comanda, dupa valoarea intregului cos:
  // aratam cat ar fi cu produsul acesta adaugat la ce e deja in cos.
  const rules = { shippingCost, shippingTiers };
  const others = cart.items.filter((it) => it.productId !== product.id);
  // Dupa „Adaugă în coș” produsul e deja in cos: aratam cosul asa cum e acum.
  const after = computeCartTotals(
    added ? cart.items : [...others, { price: unit, quantity: normalizeQuantity((inCart?.quantity || 0) + quantity) }],
    rules
  );

  useEffect(() => {
    trackEvent("view_item", {
      currency: product.currency,
      value: displayPrice(product.price),
      items: [{ item_id: product.id, item_name: product.name, price: displayPrice(product.price) }],
      content_ids: [String(product.id)],
      content_type: "product",
    });
  }, [product.id, product.name, product.price, product.currency]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inStock) return;
    cart.add({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      price: unit,
      quantity,
      image: product.image || "",
      pagePath: product.pagePath || "",
    });
    trackEvent("add_to_cart", {
      currency,
      value: productsTotal,
      items: [{ item_id: product.id, item_name: product.name, quantity, price: unit }],
      content_ids: [String(product.id)],
      content_type: "product",
      contents: [{ id: String(product.id), quantity }],
    });
    setAdded({ quantity });
  };

  return (
    <form className="pd-form pd-form--stacked" onSubmit={handleAdd}>
      <div className="eyebrow">Comandă</div>

      <div className="pd-form__summary">
        <div className="pd-form__qty">
          <label htmlFor="pd-qty">Cantitate</label>
          <input
            id="pd-qty"
            type="number"
            min={1}
            max={MAX_QUANTITY}
            value={quantity}
            onChange={(e) => { setQuantity(normalizeQuantity(e.target.value)); setAdded(null); }}
          />
        </div>
        <div className="pd-form__totals">
          <div className="pd-form__line">
            <span>{quantity} × {unit} {currency}</span>
            <span>{productsTotal} {currency}</span>
          </div>
          <div className="pd-form__line">
            <span>{shippingLabel} (o dată pe comandă)</span>
            <span>{after.shipping > 0 ? `${after.shipping} ${currency}` : "Gratuit"}</span>
          </div>
          {after.nextTier && (
            <p className="cart-ship-hint">
              {after.nextTier.cost === 0
                ? <>Mai ai <strong>{after.nextTier.remaining} {currency}</strong> până la livrare gratuită.</>
                : <>Mai ai <strong>{after.nextTier.remaining} {currency}</strong> până la transport de {after.nextTier.cost} {currency}.</>}
            </p>
          )}
        </div>
      </div>

      {/* Deasupra butonului: plata e doar online, direct catre Snep. */}
      <WarningsAbove />
      <button type="submit" className="pd-form__submit" disabled={!inStock}>
        {inStock ? "Adaugă în coș" : "Indisponibil momentan"}
      </button>
      {added && (
        <div className="cart-added" role="status">
          <p className="cart-added__msg">
            <span aria-hidden="true">✓</span> {added.quantity > 1 ? `${added.quantity} buc. adăugate` : "Adăugat"} în coș
            {cart.count > 0 && <> — în coș ai acum <strong>{cart.count}</strong> {cart.count === 1 ? "produs" : "produse"}</>}.
          </p>
          <div className="cart-added__actions">
            <a href="/cos" className="cart-added__primary">Vezi coșul / Finalizează comanda</a>
            <button type="button" className="cart-added__secondary" onClick={() => setAdded(null)}>Continuă cumpărăturile</button>
          </div>
        </div>
      )}
      <WarningBelow />
    </form>
  );
}

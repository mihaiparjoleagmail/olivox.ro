"use client";

// Contextul cosului — persista in localStorage, disponibil peste tot prin
// useCart(). Montat in layout-ul radacina, ca Header-ul (importat separat de
// fiecare pagina), pagina de produs si /cos sa citeasca acelasi cos.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CART_STORAGE_KEY, MAX_CART_ITEMS, loadCart, normalizeQuantity, saveCart, type CartItem } from "@/lib/cart";

interface CartContextValue {
  items: CartItem[];
  /** Numarul de bucati din cos (suma cantitatilor) — iconita din antet. */
  count: number;
  /** false pana se citeste localStorage — evita „Coșul este gol” clipit la incarcare. */
  hydrated: boolean;
  /** Adauga produsul; daca exista deja in cos, aduna cantitatea. */
  add: (item: Omit<CartItem, "addedAt">) => void;
  setQuantity: (productId: number, quantity: number) => void;
  remove: (productId: number) => void;
  clear: () => void;
  /** Preturile corecte trimise de server (409) — { [productId]: pret unitar }. */
  applyPrices: (prices: Record<string, number>) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const skipNextSave = useRef(true);

  useEffect(() => {
    setItems(loadCart());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (skipNextSave.current) { skipNextSave.current = false; return; }
    if (hydrated) saveCart(items);
  }, [items, hydrated]);

  // Alt tab a schimbat cosul.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === CART_STORAGE_KEY) setItems(loadCart());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const add = useCallback((item: Omit<CartItem, "addedAt">) => {
    setItems((prev) => {
      const existing = prev.find((it) => it.productId === item.productId);
      if (existing) {
        return prev.map((it) =>
          it.productId === item.productId
            ? { ...it, ...item, quantity: normalizeQuantity(it.quantity + item.quantity), addedAt: Date.now() }
            : it
        );
      }
      return [...prev, { ...item, quantity: normalizeQuantity(item.quantity), addedAt: Date.now() }].slice(-MAX_CART_ITEMS);
    });
  }, []);

  const setQuantity = useCallback((productId: number, quantity: number) => {
    setItems((prev) => prev.map((it) => (it.productId === productId ? { ...it, quantity: normalizeQuantity(quantity) } : it)));
  }, []);

  const remove = useCallback((productId: number) => {
    setItems((prev) => prev.filter((it) => it.productId !== productId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const applyPrices = useCallback((prices: Record<string, number>) => {
    setItems((prev) =>
      prev.map((it) => {
        const p = Number(prices[String(it.productId)]);
        return Number.isFinite(p) && p > 0 ? { ...it, price: p } : it;
      })
    );
  }, []);

  const count = items.reduce((s, it) => s + it.quantity, 0);

  return (
    <CartContext.Provider value={{ items, count, hydrated, add, setQuantity, remove, clear, applyPrices }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart() trebuie folosit in interiorul <CartProvider>");
  return ctx;
}

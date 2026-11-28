"use client";

import { useState, useEffect } from "react";
import { DEFAULT_CONFIG, SiteConfig } from "./site-config";
import { slugFromHost } from "./distributors";

/** Magazinul distribuitorului deschis acum (ana.olivox.ro), sau null pe olivox.ro. */
export interface StoreInfo {
  slug: string;
  name: string;
  phone: string;
  email: string;
  bio: string;
  photo_url: string;
}

let globalConfig: SiteConfig | null = null;
let storePromise: Promise<StoreInfo | null> | null = null;
let storeValue: StoreInfo | null | undefined;

function loadStore(): Promise<StoreInfo | null> {
  if (storePromise) return storePromise;
  const slug = typeof window !== "undefined" ? slugFromHost(window.location.host) : null;
  storePromise = !slug
    ? Promise.resolve(null)
    : fetch(`/api/magazin?slug=${encodeURIComponent(slug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
  storePromise.then((v) => { storeValue = v; });
  return storePromise;
}

/** In magazinul unui distribuitor, clientii il contacteaza pe el (telefon/WhatsApp, email). */
function withStore(config: SiteConfig, store: StoreInfo | null): SiteConfig {
  if (!store) return config;
  return { ...config, phone: store.phone || config.phone, emailOrders: store.email || config.emailOrders };
}

export function useConfig(): SiteConfig {
  const [config, setConfig] = useState<SiteConfig>(globalConfig || DEFAULT_CONFIG);

  useEffect(() => {
    if (globalConfig) { setConfig(globalConfig); return; }
    Promise.all([
      fetch("/api/config").then((r) => r.json()).catch(() => ({})),
      loadStore(),
    ]).then(([data, store]) => {
      const merged = withStore({ ...DEFAULT_CONFIG, ...data }, store);
      globalConfig = merged;
      setConfig(merged);
    });
  }, []);

  return config;
}

export function useStore(): StoreInfo | null {
  const [store, setStore] = useState<StoreInfo | null>(storeValue ?? null);
  useEffect(() => {
    if (storeValue !== undefined) { setStore(storeValue); return; }
    loadStore().then(setStore);
  }, []);
  return store;
}

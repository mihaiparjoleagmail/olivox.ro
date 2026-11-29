"use client";

import { useState, useEffect, useRef } from "react";
import { useConfig, useStore } from "@/lib/use-config";
import { useCart } from "@/components/CartProvider";

interface Category {
  id: number;
  name: string;
  slug: string;
  image_url: string;
  product_count: number;
}

export default function Header() {
  const config = useConfig();
  const cart = useCart();
  const store = useStore();
  const storeWa = store ? store.phone.replace(/\D/g, "").replace(/^0/, "40") : "";
  const [categories, setCategories] = useState<Category[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [showOverflow, setShowOverflow] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const handleSearchSubmit = () => {
    if (searchQuery.trim().length >= 2) {
      window.location.href = `/cautare?q=${encodeURIComponent(searchQuery.trim())}`;
    }
  };

  const toggleSearch = () => {
    setSearchOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 50);
  };

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const check = () => {
      const el = navRef.current;
      if (el) setShowOverflow(el.scrollWidth > el.clientWidth + 10);
      setIsMobile(window.innerWidth < 768);
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [categories]);

  return (
    <>
      {store && (
        <div className="store-strip">
          <div className="store-strip__inner">
            <div className="store-strip__who">
              {store.photo_url ? <img src={store.photo_url} alt="" className="store-strip__photo" width={36} height={36} /> : <span className="store-strip__photo store-strip__photo--empty" aria-hidden="true">★</span>}
              <span className="store-strip__text">
                <strong>{store.name}</strong>
                <small>distribuitor independent Snep · te ajut cu comanda</small>
              </span>
            </div>
            {storeWa && (
              <a className="store-strip__wa" href={`https://wa.me/${storeWa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            )}
            {/* coloana goala din dreapta: tine butonul WhatsApp exact pe centru */}
            <span className="store-strip__spacer" aria-hidden="true" />
          </div>
        </div>
      )}
      <header className="site-header">
        <div className="site-header__inner">
          <a href="/" className="site-header__logo" aria-label="olivox.ro — pagina principala">
            <img
              className="site-header__mark"
              src="/logo-64.webp"
              srcSet="/logo-64.webp 1x, /logo.webp 2x"
              alt=""
              width={36}
              height={36}
              decoding="async"
            />
            <span className="site-header__logo-text">
              <span dangerouslySetInnerHTML={{ __html: config.logoHtml }} />
              <span className="site-header__tagline">Produse naturiste</span>
            </span>
          </a>
          <div className={`site-search ${searchOpen ? "site-search--open" : ""}`}>
            <button className="site-search__icon" onClick={toggleSearch} type="button" aria-label="Cauta">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" width="18" height="18"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </button>
            <input ref={searchInputRef} type="text" className="site-search__input" placeholder="Cauta produs..." value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSearchSubmit(); if (e.key === "Escape") { setSearchOpen(false); setSearchQuery(""); } }}
              onBlur={() => { if (!searchQuery) setSearchOpen(false); }} />
          </div>
          <a
            href="/cos"
            className="site-cart"
            aria-label={cart.count > 0 ? `Coșul de cumpărături: ${cart.count} ${cart.count === 1 ? "produs" : "produse"}` : "Coșul de cumpărături"}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>
            {cart.hydrated && cart.count > 0 && <span className="site-cart__count">{cart.count > 99 ? "99+" : cart.count}</span>}
          </a>
          {/* Pe mobil (<768px) linkurile stau intr-un meniu restrans: intinse pe un
              rand ieseau din ecran langa logo si cautare. Vezi .site-menu-btn in CSS. */}
          <button
            type="button"
            className="site-menu-btn"
            aria-label={menuOpen ? "Inchide meniul" : "Deschide meniul"}
            aria-expanded={menuOpen}
            aria-controls="site-header-links"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
            )}
          </button>
          <nav id="site-header-links" className={`site-header__links${menuOpen ? " site-header__links--open" : ""}`} aria-label="Navigare principala">
            <a href="/olivox-supliment-antioxidant" className="site-header__link">Olivox</a>
            <a href="/ghid/suplimente-alimentare-naturale" className="site-header__link">Ghiduri</a>
            <a href="/articole" className="site-header__link">Articole</a>
            <a href="/contact" className="site-header__link">Contact</a>
            <a href="/devino-distribuitor" className="site-header__link site-header__link--star">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              Devino distribuitor
            </a>
          </nav>
        </div>

        {categories.length > 0 && (
          <div className="cat-nav-wrap">
            <nav className="cat-nav" ref={navRef}>
              <div className="cat-nav__list">
                {isMobile ? (
                  <button className="cat-nav__item cat-nav__all" onClick={() => setShowModal(true)}>
                    CATEGORII
                  </button>
                ) : (
                  <a href="/categorii" className="cat-nav__item cat-nav__all">
                    CATEGORII
                  </a>
                )}
                {categories.map((cat) => (
                  <a key={cat.id} href={`/produse/${cat.slug}`} className="cat-nav__item">
                    {cat.name}
                  </a>
                ))}
              </div>
            </nav>
            {showOverflow && (
              <button className="cat-nav__fade" onClick={() => isMobile ? setShowModal(true) : window.location.href = "/categorii"} title="Mai multe categorii" aria-label="Mai multe categorii">
                ›
              </button>
            )}
          </div>
        )}
      </header>

      {showModal && (
        <div className="cat-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="cat-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cat-modal__header">
              <h3>Categorii</h3>
              <button className="cat-modal__close" onClick={() => setShowModal(false)} aria-label="Inchide meniul de categorii">✕</button>
            </div>
            <div className="cat-modal__grid">
              {categories.map((cat) => (
                <a key={cat.id} href={`/produse/${cat.slug}`} className="cat-modal__item">
                  {cat.image_url && <img src={cat.image_url} alt={cat.name} className="cat-modal__img" />}
                  <span className="cat-modal__name">{cat.name}</span>
                  <span className="cat-modal__count">{cat.product_count}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

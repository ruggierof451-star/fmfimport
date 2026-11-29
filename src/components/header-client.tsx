"use client";
import { SectionFlag } from "@/components/flag";

import { Logo } from "@/components/logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart-context";
import { useWishlist } from "@/components/wishlist-context";
import { searchSuggestions, type SearchSuggestion } from "@/lib/search-actions";
import { NAV } from "@/lib/catalog";

const MENU = [
  {
    title: "Categorie",
    items: NAV,
  },
  {
    title: "Scopri",
    items: [
      { key: "pokemon", label: "Tutto Pokémon" },
      { key: "onepiece", label: "Tutto One Piece" },
      { key: "piu-venduti", label: "Più venduti" },
      { key: "offerte", label: "Offerte" },
    ],
  },
  {
    title: "Informazioni",
    items: [
      { key: "chi-siamo", label: "Chi siamo" },
      { key: "come-funziona", label: "Come funziona" },
      { key: "lavora-con-noi", label: "Lavora con noi" },
      { key: "assistenza", label: "Centro assistenza" },
      { key: "contatti", label: "Contatti" },
    ],
  },
];

const routeFor = (key: string) =>
  ["pokemon-jp", "pokemon-cn", "pokemon-kr", "one-piece-jp", "one-piece-cn", "bgrade", "novita", "pokemon", "onepiece", "piu-venduti", "offerte"].includes(key)
    ? `/${key}`
    : `/${key}`;

export function HeaderClient({
  isLoggedIn,
  activeKey,
  transparent,
}: {
  isLoggedIn: boolean;
  activeKey: string;
  transparent?: boolean;
}) {
  const { count, openDrawer, menuOpen, setMenuOpen } = useCart();
  const { count: wishCount } = useWishlist();
  // Rimbalzo del numero carrello quando aumenta (feedback "aggiunto al carrello").
  const prevCount = useRef(count);
  const [cartBump, setCartBump] = useState(false);
  useEffect(() => {
    if (count > prevCount.current) {
      setCartBump(true);
      const t = setTimeout(() => setCartBump(false), 450);
      prevCount.current = count;
      return () => clearTimeout(t);
    }
    prevCount.current = count;
  }, [count]);
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sugOpen, setSugOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      searchSuggestions(q).then((res) => !cancelled && setSuggestions(res));
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setSugOpen(false);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setSugOpen(false);
    router.push(`/cerca?q=${encodeURIComponent(q)}`);
  }

  return (
    <>
      <header className={transparent ? "site site-transparent" : "site"}>
        <div className="wrap hrow">
          <button
            className="burger"
            aria-label="Apri il menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
          <Link href="/" className="logo" aria-label="FMF Cards, homepage">
            <Logo priority />
          </Link>
          <div className="hicons">
            <Link className="hicon" href="/lista-desideri" aria-label={`Lista desideri, ${wishCount} prodotti`}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" strokeLinecap="round" strokeLinejoin="round"/></svg>
              <span className="lbl">Preferiti</span>
              {wishCount > 0 ? <span className="wishbadge">{wishCount}</span> : null}
            </Link>
            <Link className="hicon" href={isLoggedIn ? "/account" : "/account"}>
              <UserIcon />
              <span className="lbl">{isLoggedIn ? "Account" : "Accedi"}</span>
            </Link>
            <button className={`hicon${cartBump ? " cart-bump" : ""}`} onClick={openDrawer} aria-label={`Carrello, ${count} articoli`}>
              <CartIcon />
              <span className="lbl">Carrello</span>
              {count > 0 ? <span className="badge">{count}</span> : null}
            </button>
          </div>
        </div>
        <div className="wrap searchrow">
          <div className="search" ref={boxRef}>
            <form onSubmit={submitSearch} role="search">
              <SearchIcon />
              <label htmlFor="q" className="sr">
                Cerca prodotti
              </label>
              <input
                id="q"
                type="search"
                autoComplete="off"
                placeholder="Cerca prodotti"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSugOpen(true);
                }}
                onFocus={() => setSugOpen(true)}
                aria-expanded={sugOpen}
                aria-controls="sug"
              />
              <button type="submit">Cerca</button>
            </form>
            {sugOpen && q.trim().length >= 2 ? (
              <div className="suggest" id="sug" role="listbox">
                {suggestions.length ? (
                  <>
                    {suggestions.map((p) => (
                      <Link key={p.slug} href={`/prodotto/${p.slug}`} role="option" onClick={() => setSugOpen(false)}>
                        <span className="thumb" />
                        <span style={{ minWidth: 0 }}>
                          <div className="t1">{p.name}</div>
                          <div className="t2">{p.priceLabel}</div>
                        </span>
                      </Link>
                    ))}
                    <Link className="all" href={`/cerca?q=${encodeURIComponent(q)}`} onClick={() => setSugOpen(false)}>
                      Vedi tutti i risultati per &ldquo;{q}&rdquo; →
                    </Link>
                  </>
                ) : (
                  <div className="none">
                    Nessun prodotto per &ldquo;<b>{q}</b>&rdquo;. Prova con il codice del set (es. <b>OP-14</b>) o con il nome
                    dell&apos;espansione.
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <nav className={transparent ? "cats site-transparent" : "cats"} aria-label="Categorie">
          <div className="wrap">
            {NAV.map((n) => (
              <Link key={n.key} href={routeFor(n.key)} className={activeKey === n.key ? "on" : ""}>
                <SectionFlag sectionKey={n.key} size={12} />
                {n.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      {menuOpen ? (
        <>
          <div className="scrim" onClick={() => setMenuOpen(false)} />
          <aside className="drawer left" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="dh">
              <b>Menu</b>
              <button className="x" aria-label="Chiudi il menu" onClick={() => setMenuOpen(false)}>
                ×
              </button>
            </div>
            <nav className="db menu">
              {MENU.map((group) => (
                <div key={group.title}>
                  <h3>{group.title}</h3>
                  {group.items.map((item) => (
                    <Link key={item.key} href={routeFor(item.key)} onClick={() => setMenuOpen(false)}>
                      <SectionFlag sectionKey={item.key} size={13} />
                      {item.label}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
        </>
      ) : null}
    </>
  );
}

function UserIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}
function CartIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4h2l2.2 11h11.3L21 7H6.2" />
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
    </svg>
  );
}
function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5C5B60" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

"use client";

import { useWishlist } from "@/components/wishlist-context";

/** Cuore per aggiungere/togliere un prodotto dalla lista desideri. */
export function WishlistButton({ productId, className = "wish-btn" }: { productId: string; className?: string }) {
  const { has, toggle } = useWishlist();
  const active = has(productId);
  return (
    <button
      type="button"
      className={`${className}${active ? " on" : ""}`}
      aria-pressed={active}
      aria-label={active ? "Togli dai preferiti" : "Aggiungi ai preferiti"}
      title={active ? "Togli dai preferiti" : "Aggiungi ai preferiti"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(productId);
      }}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d="M12 21s-7.5-4.8-10-9.3C.3 8.4 1.7 5 5 5c2 0 3.2 1.1 4 2.3C9.8 6.1 11 5 13 5c3.3 0 4.7 3.4 3 6.7C19.5 16.2 12 21 12 21z"
          fill={active ? "#E3262E" : "none"}
          stroke={active ? "#E3262E" : "currentColor"}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

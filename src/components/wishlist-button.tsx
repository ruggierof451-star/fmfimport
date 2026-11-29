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
          d="M12 21.3 10.6 20C5.4 15.3 2 12.3 2 8.6 2 5.6 4.4 3.3 7.3 3.3c1.7 0 3.3.8 4.3 2.1 1-1.3 2.6-2.1 4.3-2.1 2.9 0 5.3 2.3 5.3 5.3 0 3.7-3.4 6.7-8.6 11.4L12 21.3z"
          fill={active ? "#E3262E" : "none"}
          stroke={active ? "#E3262E" : "currentColor"}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

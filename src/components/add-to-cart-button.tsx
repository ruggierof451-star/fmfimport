"use client";

import { useState } from "react";
import { useCart } from "@/components/cart-context";
import { centsToEuro, trackMeta } from "@/lib/meta-pixel";

export function AddToCartButton({
  productId,
  quantity = 1,
  label,
  className = "btn btn-gold",
  disabled = false,
  priceCents,
}: {
  productId: string;
  quantity?: number;
  label?: string;
  className?: string;
  disabled?: boolean;
  /** Prezzo unitario mostrato, per il valore dell'evento AddToCart di Meta. */
  priceCents?: number | null;
}) {
  const { addItem, showToast } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      onClick={() => {
        addItem(productId, quantity);
        trackMeta("AddToCart", {
          content_ids: [productId],
          content_type: "product",
          contents: [{ id: productId, quantity }],
          currency: "EUR",
          ...(priceCents != null ? { value: centsToEuro(priceCents * quantity) } : {}),
        });
        showToast("Aggiunto al carrello");
        setJustAdded(true);
        setTimeout(() => setJustAdded(false), 1400);
      }}
    >
      {disabled ? "Esaurito" : justAdded ? "✓ Aggiunto!" : label ?? "Aggiungi al carrello"}
    </button>
  );
}

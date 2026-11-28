"use client";

import { useState } from "react";
import { useCart } from "@/components/cart-context";

export function AddToCartButton({
  productId,
  quantity = 1,
  label,
  className = "btn btn-gold",
  disabled = false,
}: {
  productId: string;
  quantity?: number;
  label?: string;
  className?: string;
  disabled?: boolean;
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
        showToast("Aggiunto al carrello");
        setJustAdded(true);
        setTimeout(() => setJustAdded(false), 1400);
      }}
    >
      {disabled ? "Esaurito" : justAdded ? "✓ Aggiunto!" : label ?? "Aggiungi al carrello"}
    </button>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { hasMarketingConsent } from "@/lib/consent";
import { useConsent } from "@/lib/consent-hooks";
import { revokeMetaPixel, trackMeta } from "@/lib/meta-pixel";

/** PageView a ogni cambio pagina, solo dopo il consenso ai cookie di marketing. */
export function MetaPixel() {
  const pathname = usePathname();
  const enabled = useConsent() === "all";
  const wasEnabled = useRef(false);

  useEffect(() => {
    // Consenso revocato in questa pagina: ferma il pixel e cancella i suoi cookie.
    if (wasEnabled.current && !enabled) revokeMetaPixel();
    wasEnabled.current = enabled;
  }, [enabled]);

  useEffect(() => {
    if (enabled) trackMeta("PageView");
  }, [enabled, pathname]);

  return null;
}

/** Invia un evento una sola volta quando la pagina viene mostrata (es. ViewContent). */
export function MetaEvent({
  event,
  params,
  eventId,
  onceKey,
}: {
  event: string;
  params?: Record<string, unknown>;
  eventId?: string;
  /** Se presente, l'evento parte una sola volta per questo browser (es. un acquisto). */
  onceKey?: string;
}) {
  const paramsJson = JSON.stringify(params ?? {});
  useEffect(() => {
    if (!hasMarketingConsent()) return;
    if (onceKey) {
      try {
        const key = `fmf_meta_${onceKey}`;
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch {
        // senza storage l'eventID evita comunque il doppio conteggio lato Meta
      }
    }
    trackMeta(event, JSON.parse(paramsJson), eventId);
  }, [event, paramsJson, eventId, onceKey]);
  return null;
}

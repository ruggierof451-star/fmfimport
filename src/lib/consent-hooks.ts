"use client";

import { useSyncExternalStore } from "react";
import { CONSENT_EVENT, readConsent, type Consent } from "./consent";

function subscribe(onChange: () => void) {
  window.addEventListener(CONSENT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CONSENT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Scelta sui cookie salvata nel browser. Sul server (e al primo render) vale "pending",
 * così niente banner né pixel prima di aver letto il browser.
 */
export function useConsent(): Consent | null | "pending" {
  return useSyncExternalStore(subscribe, readConsent, () => "pending" as const);
}

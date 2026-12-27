import { describe, it, expect } from "vitest";
import { signPayload, verifySignature } from "@/lib/manager-bridge";

const S = "x".repeat(40);
describe("firma del ponte con il gestionale", () => {
  const now = 1_800_000_000_000;
  const body = JSON.stringify({ externalId: "p1", quantity: 5 });
  it("accetta una firma valida e fresca", () => {
    expect(verifySignature(S, String(now), signPayload(S, String(now), body), body, now + 1000)).toBe(true);
  });
  it("rifiuta corpo alterato, segreto errato, firma mancante, replay oltre 5 minuti, segreto corto", () => {
    const sig = signPayload(S, String(now), body);
    expect(verifySignature(S, String(now), sig, body.replace("5", "500"), now)).toBe(false);
    expect(verifySignature("y".repeat(40), String(now), sig, body, now)).toBe(false);
    expect(verifySignature(S, String(now), null, body, now)).toBe(false);
    expect(verifySignature(S, String(now), sig, body, now + 6 * 60_000)).toBe(false);
    expect(verifySignature("corto", String(now), signPayload("corto", String(now), body), body, now)).toBe(false);
    expect(verifySignature(undefined, String(now), sig, body, now)).toBe(false);
  });
});

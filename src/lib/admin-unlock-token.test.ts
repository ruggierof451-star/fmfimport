import { beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signAdminUnlock, verifyAdminUnlockToken } from "./admin-unlock-token";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-for-unit-tests-only-1234567890";
});

describe("token di sblocco admin (PIN)", () => {
  it("accetta un token appena firmato e restituisce l'admin a cui è legato", async () => {
    const token = await signAdminUnlock("admin-1");
    expect(await verifyAdminUnlockToken(token)).toBe("admin-1");
  });

  it("rifiuta un token manomesso", async () => {
    const token = await signAdminUnlock("admin-1");
    const tampered = token.slice(0, -4) + "AAAA";
    expect(await verifyAdminUnlockToken(tampered)).toBeNull();
  });

  it("rifiuta una stringa qualunque (cookie inventato a mano)", async () => {
    expect(await verifyAdminUnlockToken("1")).toBeNull();
    expect(await verifyAdminUnlockToken("true")).toBeNull();
    expect(await verifyAdminUnlockToken("")).toBeNull();
  });

  it("rifiuta un token firmato con un'altra chiave", async () => {
    const forged = await new SignJWT({ k: "admin-unlock", userId: "admin-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("10m")
      .sign(new TextEncoder().encode("un-altra-chiave-segreta-sbagliata-123456"));
    expect(await verifyAdminUnlockToken(forged)).toBeNull();
  });

  it("rifiuta un token scaduto", async () => {
    const expired = await new SignJWT({ k: "admin-unlock", userId: "admin-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
    expect(await verifyAdminUnlockToken(expired)).toBeNull();
  });

  it("rifiuta un token valido ma di altro tipo (es. una sessione normale)", async () => {
    const other = await new SignJWT({ userId: "admin-1", role: "ADMIN", email: "a@b.it" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("10m")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
    expect(await verifyAdminUnlockToken(other)).toBeNull();
  });
});

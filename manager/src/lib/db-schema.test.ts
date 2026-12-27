import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { managerSchema, tblSql } from "@/lib/db-schema";

function walk(d: string): string[] {
  return readdirSync(d).flatMap((f) => { const p = join(d, f); return f === "generated" || f === "node_modules" ? [] : statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : []; });
}

describe("query SQL grezze e schema", () => {
  it("nessuna query grezza nomina una tabella del gestionale senza schema (causa di «relation InvBalance does not exist»)", () => {
    const bad: string[] = [];
    for (const f of [...walk("src"), ...walk("scripts")]) {
      const t = readFileSync(f, "utf8");
      for (const m of t.matchAll(/(FROM|JOIN|INTO|UPDATE|TABLE)\s+"(Inv\w+|SaleLine|LiveSession|StaffUser|PairingSession|PairedScan|SkuAlias|LoginAttempt|ApiClient)"/g)) bad.push(`${f}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
  it("lo schema arriva da DATABASE_URL e non può essere public", () => {
    expect(managerSchema("postgresql://u:p@h/db?sslmode=require&schema=manager")).toBe("manager");
    expect(managerSchema("postgresql://u:p@h/db?schema=prova_1")).toBe("prova_1");
    expect(() => managerSchema("postgresql://u:p@h/db?schema=public")).toThrow();
    expect(() => managerSchema('postgresql://u:p@h/db?schema=x";drop')).toThrow();
    expect(managerSchema("postgresql://u:p@h/db?schema=manager%0A")).toBe("manager"); // a capo copiato per errore
    expect(managerSchema("postgresql://u:p@h/db?sslmode=require&schema=manager ")).toBe("manager");
    expect(managerSchema('postgresql://u:p@h/db?schema="manager"')).toBe("manager");
    expect(() => managerSchema("postgresql://u:p@h/db?sslmode=require")).toThrow(/schema=manager/);
    process.env.DATABASE_URL = "postgresql://u:p@h/db?schema=manager";
    expect(tblSql("InvBalance")).toBe('"manager"."InvBalance"');
  });
});

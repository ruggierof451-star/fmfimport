export type Role = "ADMIN" | "OPERATOR" | "VIEWER";
export type Perm = "read" | "stock" | "adjust" | "costs" | "users" | "integrations";

/** Matrice ruoli: l'admin gestisce integrazioni, costi, utenti e rettifiche; l'operatore carichi, scansione, prelievi e ordini; la sola lettura non modifica nulla. */
const MATRIX: Record<Role, Perm[]> = {
  VIEWER: ["read"],
  OPERATOR: ["read", "stock"],
  ADMIN: ["read", "stock", "adjust", "costs", "users", "integrations"],
};
export const can = (role: Role | null | undefined, perm: Perm) => !!role && MATRIX[role].includes(perm);

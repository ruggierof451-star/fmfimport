/** Crea/aggiorna un account del team: npm run user:create -- email ruolo(ADMIN|OPERATOR|VIEWER) [nome]; la password si legge da MANAGER_NEW_PASSWORD (mai da riga di comando). */
import "dotenv/config";
import bcrypt from "bcryptjs";

async function main() {
  const [email, role = "OPERATOR", name] = process.argv.slice(2);
  const pw = process.env.MANAGER_NEW_PASSWORD;
  if (!email || !["ADMIN", "OPERATOR", "VIEWER"].includes(role)) throw new Error("Uso: MANAGER_NEW_PASSWORD=… npm run user:create -- email ADMIN|OPERATOR|VIEWER [nome]");
  if (!pw || pw.length < 10) throw new Error("Imposta MANAGER_NEW_PASSWORD (almeno 10 caratteri).");
  const { prisma } = await import("../src/lib/prisma");
  const passwordHash = await bcrypt.hash(pw, 12);
  await prisma.staffUser.upsert({ where: { email: email.toLowerCase() }, create: { email: email.toLowerCase(), role: role as "ADMIN", name, passwordHash }, update: { role: role as "ADMIN", passwordHash, active: true, name } });
  console.log(`Account ${email} (${role}) pronto.`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });

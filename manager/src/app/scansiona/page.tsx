import { Scanner } from "@/components/inv/scanner";
import { prisma } from "@/lib/prisma";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Scansiona" };

export default async function ScanPage() {
  const locations = await prisma.invLocation.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } });
  const user = await currentUser();
  return <Scanner locations={locations} role={user?.role ?? "VIEWER"} />;
}

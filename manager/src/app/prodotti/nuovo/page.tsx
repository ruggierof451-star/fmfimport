import { NewSkuForm } from "@/components/inv/forms";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function NuovoProdotto() {
  const packs = await prisma.invSku.findMany({ where: { kind: { not: "BOX" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return <NewSkuForm boxChildren={packs} />;
}

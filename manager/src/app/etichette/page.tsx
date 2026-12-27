import { prisma } from "@/lib/prisma";
import { LabelPicker } from "@/components/inv/label-picker";

export const dynamic = "force-dynamic";

export default async function EtichettePage() {
  const skus = await prisma.invSku.findMany({ where: { active: true }, select: { id: true, name: true, code: true, language: true, format: true }, orderBy: { name: "asc" } });
  return <LabelPicker skus={skus} />;
}

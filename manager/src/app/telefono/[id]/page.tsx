import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { PhoneScanner } from "@/components/inv/pairing-ui";

export const dynamic = "force-dynamic";

export default async function Telefono({ params }: { params: Promise<{ id: string }> }) {
  if (!(await requirePerm("stock"))) redirect("/");
  const { id } = await params;
  return <PhoneScanner id={id} />;
}

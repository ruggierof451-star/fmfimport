import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { Station, PhoneConfirm } from "@/components/inv/pairing-ui";

export const dynamic = "force-dynamic";

export default async function AbbinaPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const u = await requirePerm("stock");
  if (!u) redirect("/");
  const { c } = await searchParams;
  return c ? <PhoneConfirm code={c} /> : <Station />;
}

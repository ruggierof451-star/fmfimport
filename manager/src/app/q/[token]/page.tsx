import Link from "next/link";
import { SkuActions } from "@/components/inv/sku-actions";
import { getSkuSummary } from "@/lib/inventory/queries";
import { prisma } from "@/lib/prisma";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Apertura da fotocamera normale: mostra la scheda, non registra nulla (anteprima e refresh sono innocui). */
export default async function QrLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await currentUser();
  const [sku, locations] = await Promise.all([getSkuSummary({ qrToken: token }), prisma.invLocation.findMany({ where: { active: true }, select: { id: true, code: true, name: true } })]);
  if (!sku) return <div className="admin-card">QR non riconosciuto. <Link href="/scansiona">Cerca manualmente</Link></div>;
  return (
    <div style={{ maxWidth: 560 }}>
      <SkuActions initial={sku} locations={locations} role={user?.role ?? "VIEWER"} />
      <p style={{ marginTop: 10 }}><Link href={`/prodotti/${sku.id}`}>Storico e dettagli →</Link></p>
    </div>
  );
}

import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const ITEMS: { href: string; title: string; text: string; perm: "read" | "stock" | "adjust" | "users" | "integrations" | "costs" }[] = [
  { href: "/vendite", title: "Vendite e resi", text: "Per numero ordine, annulla o rendi", perm: "read" },
  { href: "/impostazioni", title: "Costi standard", text: "Commissioni, spedizione, imballo", perm: "costs" },
  { href: "/movimenti", title: "Movimenti", text: "Storico di ogni operazione", perm: "read" },
  { href: "/etichette", title: "Etichette QR", text: "Stampa A4 o termica", perm: "read" },
  { href: "/abbina", title: "Abbina al PC", text: "Usa il telefono come lettore", perm: "stock" },
  { href: "/importa", title: "Importa da CSV", text: "Giacenze iniziali", perm: "adjust" },
  { href: "/integrazioni", title: "Integrazioni", text: "Sito e TikTok Shop", perm: "integrations" },
  { href: "/utenti", title: "Utenti e ruoli", text: "Account del team", perm: "users" },
  { href: "/api/movimenti.csv", title: "Esporta movimenti", text: "File CSV", perm: "read" },
];

export default async function AltroPage() {
  const u = await currentUser();
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <h1>Altro</h1>
      <div className="inv-menu">
        {ITEMS.filter((i) => can(u?.role, i.perm)).map((i) => <Link key={i.href} href={i.href} prefetch={false}>{i.title}<span>{i.text}</span></Link>)}
      </div>
    </div>
  );
}

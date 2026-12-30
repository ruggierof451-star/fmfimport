import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Prisma, Game, Language } from "@/generated/prisma";
import { formatEuro } from "@/lib/pricing";
import { cleanProductName } from "@/lib/product-art";
import { BackButton } from "@/components/back-button";
import { AdminProductQuickActions } from "@/components/admin-product-quick-actions";
import { AdminDeleteAllProducts } from "@/components/admin-delete-all-products";

export const metadata = { title: "Admin · Prodotti" };

type View = "disponibili" | "esauriti" | "archiviati" | "eliminati";
type GameFilter = "POKEMON" | "ONE_PIECE" | "ALTRI";

const TABS: { key: View; label: string }[] = [
  { key: "disponibili", label: "Disponibili" },
  { key: "esauriti", label: "Esauriti" },
  { key: "archiviati", label: "Archiviati" },
  { key: "eliminati", label: "Eliminati" },
];

const GAME_FILTERS: { key: GameFilter; label: string }[] = [
  { key: "POKEMON", label: "Pokémon" },
  { key: "ONE_PIECE", label: "One Piece" },
  { key: "ALTRI", label: "Altri TCG" },
];

const LANGUAGE_FILTERS: { key: Language; label: string }[] = [
  { key: "IT", label: "Italiano" },
  { key: "JP", label: "Giapponese" },
  { key: "CN", label: "Cinese" },
  { key: "KR", label: "Coreano" },
  { key: "EN", label: "Inglese" },
];

// Stesso criterio del filtro "Disponibilità" del catalogo pubblico (Product.onOrder).
const AVAILABILITY_FILTERS: { key: string; label: string; onOrder: boolean }[] = [
  { key: "magazzino", label: "Disponibili in magazzino", onOrder: false },
  { key: "importazione", label: "Prodotti di importazione", onOrder: true },
];

const PAGE_SIZE = 50;

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; game?: string; lang?: string; avail?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const view: View = (TABS.some((t) => t.key === sp.view) ? sp.view : "disponibili") as View;
  const gameFilter: GameFilter | undefined = GAME_FILTERS.some((g) => g.key === sp.game) ? (sp.game as GameFilter) : undefined;
  const langFilter: Language | undefined = LANGUAGE_FILTERS.some((l) => l.key === sp.lang) ? (sp.lang as Language) : undefined;
  const availFilter = AVAILABILITY_FILTERS.find((a) => a.key === sp.avail);
  const page = Math.max(1, Number(sp.page) || 1);

  const where: Prisma.ProductWhereInput = {};
  if (sp.q) where.name = { contains: sp.q, mode: "insensitive" };
  if (gameFilter === "POKEMON") where.game = Game.POKEMON;
  else if (gameFilter === "ONE_PIECE") where.game = Game.ONE_PIECE;
  else if (gameFilter === "ALTRI") where.game = { in: [Game.YUGIOH, Game.DRAGON_BALL] };
  if (langFilter) where.language = langFilter;
  if (availFilter) where.onOrder = availFilter.onOrder;

  if (view === "eliminati") {
    where.deletedAt = { not: null };
  } else if (view === "archiviati") {
    where.deletedAt = null;
    where.archived = true;
  } else if (view === "esauriti") {
    where.deletedAt = null;
    where.archived = false;
    where.stockQty = 0;
  } else {
    where.deletedAt = null;
    where.archived = false;
    where.OR = [{ stockQty: null }, { stockQty: { gt: 0 } }];
  }

  const [products, total, counts] = await Promise.all([
    prisma.product.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.product.count({ where }),
    Promise.all([
      prisma.product.count({ where: { deletedAt: null, archived: false, OR: [{ stockQty: null }, { stockQty: { gt: 0 } }] } }),
      prisma.product.count({ where: { deletedAt: null, archived: false, stockQty: 0 } }),
      prisma.product.count({ where: { deletedAt: null, archived: true } }),
      prisma.product.count({ where: { deletedAt: { not: null } } }),
    ]),
  ]);
  const countByView: Record<View, number> = {
    disponibili: counts[0],
    esauriti: counts[1],
    archiviati: counts[2],
    eliminati: counts[3],
  };
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Costruisce l'URL della lista mantenendo i filtri attuali, cambiandone solo alcuni.
  const buildHref = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { view, q: sp.q, game: gameFilter, lang: langFilter, avail: availFilter?.key, page: String(page), ...overrides };
    if (merged.view && merged.view !== "disponibili") params.set("view", merged.view);
    if (merged.q) params.set("q", merged.q);
    if (merged.game) params.set("game", merged.game);
    if (merged.lang) params.set("lang", merged.lang);
    if (merged.avail) params.set("avail", merged.avail);
    if (merged.page && merged.page !== "1") params.set("page", merged.page);
    const qs = params.toString();
    return `/admin/prodotti${qs ? `?${qs}` : ""}`;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <BackButton />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <h1 style={{ fontSize: 26, fontWeight: 600 }}>Prodotti ({total})</h1>
        <Link href="/admin/prodotti/nuovo" className="btn btn-sm" style={{ background: "var(--gold)", color: "#000" }}>
          + Nuovo prodotto
        </Link>
      </div>

      <form style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "stretch" }}>
        <input type="hidden" name="view" value={view} />
        <input
          className="in"
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="Cerca per nome…"
          style={{ flex: "2 1 220px", width: "auto" }}
        />
        <select className="in" name="game" defaultValue={gameFilter ?? ""} style={{ flex: "1 1 170px", width: "auto" }}>
          <option value="">Tutti i giochi</option>
          {GAME_FILTERS.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </select>
        <select className="in" name="lang" defaultValue={langFilter ?? ""} style={{ flex: "1 1 170px", width: "auto" }}>
          <option value="">Tutte le lingue</option>
          {LANGUAGE_FILTERS.map((l) => (
            <option key={l.key} value={l.key}>
              {l.label}
            </option>
          ))}
        </select>
        <select className="in" name="avail" defaultValue={availFilter?.key ?? ""} style={{ flex: "1 1 210px", width: "auto" }}>
          <option value="">Magazzino e importazione</option>
          {AVAILABILITY_FILTERS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
            </option>
          ))}
        </select>
        <button className="btn btn-dark btn-sm" type="submit" style={{ flex: "0 0 auto" }}>
          Filtra
        </button>
      </form>

      <div className="seg" style={{ background: "var(--soft)", alignSelf: "flex-start" }} role="tablist">
        {TABS.map((t) => (
          <Link key={t.key} href={buildHref({ view: t.key, page: undefined })} role="tab" className={view === t.key ? "on" : ""}>
            {t.label} ({countByView[t.key]})
          </Link>
        ))}
      </div>

      {view !== "eliminati" ? (
        <AdminDeleteAllProducts total={countByView.disponibili + countByView.esauriti + countByView.archiviati} />
      ) : null}

      <div className="admin-card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="admin">
          <thead>
            <tr>
              <th>Prodotto</th>
              <th>Categoria</th>
              <th>Lingua</th>
              <th>Prezzo</th>
              <th>Prezzo rivenditore</th>
              <th>Stock</th>
              <th>Pubblicato</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>
                  {cleanProductName(p.name)}
                  {p.heroFeatured ? (
                    <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, color: "var(--gold)", whiteSpace: "nowrap" }}>
                      ★ Vetrina home
                    </span>
                  ) : null}
                </td>
                <td>{p.category}</td>
                <td>{LANGUAGE_FILTERS.find((l) => l.key === p.language)?.label ?? p.language}</td>
                <td>{p.priceCents != null ? formatEuro(p.priceCents) : <span className="muted">non in vendita</span>}</td>
                <td>{p.resellerPriceCents != null ? formatEuro(p.resellerPriceCents) : "—"}</td>
                <td>{p.stockQty ?? "n/d"}</td>
                <td>{p.published ? "Sì" : "No"}</td>
                <td>
                  <Link href={`/admin/prodotti/${p.id}`}>Modifica</Link>
                </td>
                <td>
                  <AdminProductQuickActions id={p.id} archived={p.archived} deleted={!!p.deletedAt} />
                </td>
              </tr>
            ))}
            {products.length === 0 ? (
              <tr>
                <td colSpan={9} className="muted">
                  Nessun prodotto in questa sezione.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12 }}>
          {page > 1 ? (
            <Link className="btn btn-sm" href={buildHref({ page: String(page - 1) })}>
              ← Pagina precedente
            </Link>
          ) : null}
          <span className="muted">
            Pagina {page} di {totalPages}
          </span>
          {page < totalPages ? (
            <Link className="btn btn-sm" href={buildHref({ page: String(page + 1) })}>
              Pagina successiva →
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

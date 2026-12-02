"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateProductAction, deleteProductAction, archiveProductAction, unarchiveProductAction } from "@/lib/admin-actions";
import { ImageUploadField } from "@/components/image-upload-field";
import { AdminGalleryField } from "@/components/admin-gallery-field";
import { AdminAutoPrice, AdminVatRegimeSelect } from "@/components/admin-auto-price";
import { AdminVariantsEditor, variantDraftsFrom, variantsPayload } from "@/components/admin-variants-editor";
import { AdminResellerTiersEditor, tierDraftsFrom, tiersPayload } from "@/components/admin-reseller-tiers-editor";
import type { Product, ProductVariant, ResellerPriceTier } from "@/generated/prisma";

const CATEGORY_OPTIONS = [
  { value: "pokemon-it", label: "Pokémon Italiano" },
  { value: "pokemon-jp", label: "Pokémon Giapponese" },
  { value: "pokemon-cn", label: "Pokémon Cinese" },
  { value: "pokemon-kr", label: "Pokémon Coreano" },
  { value: "one-piece-jp", label: "One Piece Giapponese" },
  { value: "one-piece-cn", label: "One Piece Cinese" },
  { value: "yugioh", label: "Yu-Gi-Oh!" },
  { value: "dragon-ball", label: "Dragon Ball" },
  { value: "carte-singole-gradate", label: "Carte singole · Gradate" },
  { value: "carte-singole-raw", label: "Carte singole · Raw" },
];

// Carte singole: il gioco si sceglie a mano (Pokémon, One Piece, ...), come la lingua.
const SINGLE_CARD_CATEGORIES = new Set(["carte-singole-gradate", "carte-singole-raw"]);
const GAME_OPTIONS = [
  { value: "POKEMON", label: "Pokémon" },
  { value: "ONE_PIECE", label: "One Piece" },
  { value: "YUGIOH", label: "Yu-Gi-Oh!" },
  { value: "DRAGON_BALL", label: "Dragon Ball" },
] as const;
type GameValue = (typeof GAME_OPTIONS)[number]["value"];

const LANGUAGE_OPTIONS = [
  { value: "JP", label: "Giapponese" },
  { value: "EN", label: "Inglese" },
  { value: "IT", label: "Italiano" },
  { value: "CN", label: "Cinese" },
  { value: "KR", label: "Coreano" },
];

const JP_CATEGORIES = new Set(["pokemon-jp", "one-piece-jp"]);
const FREE_LANGUAGE_CATEGORIES = new Set(["yugioh", "dragon-ball", "carte-singole-gradate", "carte-singole-raw"]);

const DEFAULT_TYPES = ["Booster box", "Slim box", "Display", "Tin", "Deck", "Collection", "Promo e pack", "Accessori", "Carta singola"];

export function AdminProductForm({
  product,
  existingTypes = [],
  isToreca = false,
}: {
  product: Product & { variants: ProductVariant[]; resellerTiers: ResellerPriceTier[] };
  /** true se il prodotto viene dall'importazione Toreca: regime IVA sempre ordinario. */
  isToreca?: boolean;
  existingTypes?: string[];
}) {
  const router = useRouter();
  const typeOptions = Array.from(new Set([...DEFAULT_TYPES, ...existingTypes, product.type])).sort((a, b) =>
    a.localeCompare(b, "it")
  );
  const [name, setName] = useState(product.name);
  const [category, setCategory] = useState(product.category);
  const [productSetName, setProductSetName] = useState(product.setName);
  const [type, setType] = useState(product.type);
  const [customType, setCustomType] = useState("");
  const [imageUrl, setImageUrl] = useState(product.imageUrl ?? "");
  const [extraImages, setExtraImages] = useState<string[]>(product.extraImages ?? []);
  const [description, setDescription] = useState(product.description ?? "");
  const [isNew, setIsNew] = useState(product.isNew);
  const [isPreorder, setIsPreorder] = useState(product.isPreorder);
  const [preorderReleaseInfo, setPreorderReleaseInfo] = useState(product.preorderReleaseInfo ?? "");
  const [heroFeatured, setHeroFeatured] = useState(product.heroFeatured);
  const [onOrder, setOnOrder] = useState(product.onOrder);
  const [game, setGame] = useState<GameValue>(product.game);
  const [priceEuro, setPriceEuro] = useState(product.priceCents != null ? (product.priceCents / 100).toFixed(2) : "");
  const [resellerPriceEuro, setResellerPriceEuro] = useState(
    product.resellerPriceCents != null ? (product.resellerPriceCents / 100).toFixed(2) : ""
  );
  const [noWrapPriceEuro, setNoWrapPriceEuro] = useState(
    product.noWrapPriceCents != null ? (product.noWrapPriceCents / 100).toFixed(2) : ""
  );
  const [damagedPriceEuro, setDamagedPriceEuro] = useState(
    product.damagedPriceCents != null ? (product.damagedPriceCents / 100).toFixed(2) : ""
  );
  const [costEuro, setCostEuro] = useState(product.supplierCostCents != null ? (product.supplierCostCents / 100).toFixed(2) : "");
  const [vatRegime, setVatRegime] = useState<"ORDINARY" | "MARGIN">(product.vatRegime);
  const [priceManual, setPriceManual] = useState(product.priceManual);
  const costCentsNow = toCents(costEuro);
  const [stockQty, setStockQty] = useState(product.stockQty != null ? String(product.stockQty) : "");
  const [weightGrams, setWeightGrams] = useState(product.weightGrams != null ? String(product.weightGrams) : "");
  const [published, setPublished] = useState(product.published);
  const [variants, setVariants] = useState(() => variantDraftsFrom(product.variants));
  const [tiers, setTiers] = useState(() => tierDraftsFrom(product.resellerTiers));
  const [language, setLanguage] = useState<"IT" | "JP" | "CN" | "KR" | "EN">(product.language);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");

  const CATEGORY_TO_GAME_LANG: Record<
    string,
    { game: "POKEMON" | "ONE_PIECE" | "YUGIOH" | "DRAGON_BALL"; language: "IT" | "JP" | "CN" | "KR" | "EN" }
  > = {
    "pokemon-it": { game: "POKEMON", language: "IT" },
    "pokemon-jp": { game: "POKEMON", language: "JP" },
    "pokemon-cn": { game: "POKEMON", language: "CN" },
    "pokemon-kr": { game: "POKEMON", language: "KR" },
    "one-piece-jp": { game: "ONE_PIECE", language: "JP" },
    "one-piece-cn": { game: "ONE_PIECE", language: "CN" },
    yugioh: { game: "YUGIOH", language: "JP" },
    "dragon-ball": { game: "DRAGON_BALL", language: "JP" },
    "carte-singole-gradate": { game: "POKEMON", language: "IT" },
    "carte-singole-raw": { game: "POKEMON", language: "IT" },
  };

  function toCents(euro: string): number | null {
    return euro.trim() === "" ? null : Math.round(parseFloat(euro.replace(",", ".")) * 100);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    const { game: categoryGame, language: defaultLanguage } = CATEGORY_TO_GAME_LANG[category] ?? CATEGORY_TO_GAME_LANG["pokemon-jp"];
    const finalGame = SINGLE_CARD_CATEGORIES.has(category) ? game : categoryGame;
    const finalLanguage = FREE_LANGUAGE_CATEGORIES.has(category) ? language : defaultLanguage;
    const finalType = type === "__altro__" ? customType.trim() : type;
    if (!finalType) {
      setMessage("Specifica il tipo di prodotto.");
      setSaving(false);
      return;
    }
    const variantsResult = variantsPayload(variants);
    if (!variantsResult.ok) {
      setMessage(variantsResult.error);
      setSaving(false);
      return;
    }
    const tiersResult = tiersPayload(tiers);
    if (!tiersResult.ok) {
      setMessage(tiersResult.error);
      setSaving(false);
      return;
    }
    const result = await updateProductAction({
      id: product.id,
      name,
      category: category as NonNullable<Parameters<typeof updateProductAction>[0]["category"]>,
      heroFeatured,
      onOrder,
      game: finalGame,
      language: finalLanguage,
      setName: productSetName,
      type: finalType,
      imageUrl: imageUrl.trim() === "" ? null : imageUrl.trim(),
      extraImages,
      description: description.trim() === "" ? null : description,
      isNew,
      isPreorder,
      preorderReleaseInfo: isPreorder && preorderReleaseInfo.trim() !== "" ? preorderReleaseInfo.trim() : null,
      priceCents: toCents(priceEuro),
      resellerPriceCents: toCents(resellerPriceEuro),
      supplierCostCents: toCents(costEuro),
      vatRegime: isToreca ? "ORDINARY" : vatRegime,
      priceManual: costCentsNow != null && priceManual,
      stockQty: stockQty.trim() === "" ? null : parseInt(stockQty, 10),
      published,
      noWrapPriceCents: JP_CATEGORIES.has(category) && type === "Booster box" ? toCents(noWrapPriceEuro) : null,
      damagedPriceCents: JP_CATEGORIES.has(category) && type === "Booster box" ? toCents(damagedPriceEuro) : null,
      weightGrams: weightGrams.trim() === "" ? null : parseInt(weightGrams, 10),
      variants: variantsResult.variants,
      resellerTiers: tiersResult.tiers,
    });
    setSaving(false);
    if (result.ok) {
      setMessage("Salvato.");
      router.refresh();
    } else {
      setMessage(result.error ?? "Errore durante il salvataggio.");
    }
  }

  async function handleDelete() {
    if (!confirm(`Eliminare "${name}"? Sparisce dal sito ma resta recuperabile dalla sezione Eliminati.`)) return;
    setDeleting(true);
    setMessage("");
    const result = await deleteProductAction({ id: product.id });
    if (result.ok) {
      router.push("/admin/prodotti");
    } else {
      setDeleting(false);
      setMessage(result.error ?? "Errore durante l'eliminazione.");
    }
  }

  async function handleArchiveToggle() {
    setSaving(true);
    setMessage("");
    const result = product.archived ? await unarchiveProductAction({ id: product.id }) : await archiveProductAction({ id: product.id });
    setSaving(false);
    if (result.ok) {
      router.refresh();
    } else {
      setMessage(result.error ?? "Errore.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="admin-card" style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 560 }}>
      {message ? <div className={`alert ${message === "Salvato." ? "ok" : "err"}`}>{message}</div> : null}

      <label className="fl">
        Nome prodotto
        <input className="in" value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="fl">
        Categoria
        <select className="in" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <label className="fl">
        Nome set
        <input className="in" value={productSetName} onChange={(e) => setProductSetName(e.target.value)} />
      </label>

      <label className="fl">
        Tipo
        <select className="in" value={type} onChange={(e) => setType(e.target.value)}>
          {typeOptions.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          <option value="__altro__">Altro…</option>
        </select>
      </label>

      {type === "__altro__" ? (
        <label className="fl">
          Specifica il tipo
          <input className="in" value={customType} onChange={(e) => setCustomType(e.target.value)} placeholder="es. Scatola regalo" />
        </label>
      ) : null}

      {SINGLE_CARD_CATEGORIES.has(category) ? (
        <label className="fl">
          Gioco
          <select className="in" value={game} onChange={(e) => setGame(e.target.value as GameValue)}>
            {GAME_OPTIONS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {FREE_LANGUAGE_CATEGORIES.has(category) ? (
        <label className="fl">
          Lingua / edizione
          <select className="in" value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
            {LANGUAGE_OPTIONS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <ImageUploadField value={imageUrl} onChange={setImageUrl} />
      <AdminGalleryField value={extraImages} onChange={setExtraImages} />

      <label className="fl">
        Descrizione (HTML consentito)
        <textarea className="in" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>

      <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>Disponibilità</legend>
        <label className="check">
          <input type="radio" name="availability" checked={!onOrder} onChange={() => setOnOrder(false)} />
          Disponibile in magazzino (spedizione 1-3 giorni lavorativi)
        </label>
        <label className="check">
          <input type="radio" name="availability" checked={onOrder} onChange={() => setOnOrder(true)} />
          Disponibile su ordinazione (importazione, circa 10-12 giorni lavorativi)
        </label>
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={isNew} onChange={(e) => setIsNew(e.target.checked)} />
        Mostra come novità in homepage
      </label>

      <label className="check">
        <input type="checkbox" checked={heroFeatured} onChange={(e) => setHeroFeatured(e.target.checked)} />
        Mostra nella vetrina a ruota in cima alla home (massimo 3 prodotti)
      </label>

      <label className="check">
        <input type="checkbox" checked={isPreorder} onChange={(e) => setIsPreorder(e.target.checked)} />
        Preordine
      </label>
      {isPreorder ? (
        <label className="fl">
          Data di uscita (mostrata al cliente, es. &quot;Marzo 2026&quot; o &quot;15/03/2026&quot;)
          <input className="in" value={preorderReleaseInfo} onChange={(e) => setPreorderReleaseInfo(e.target.value)} placeholder="Es. Marzo 2026" />
        </label>
      ) : null}

      <hr style={{ border: "none", borderTop: "1px solid #2A2A2A", margin: "4px 0" }} />

      <label className="fl">
        Costo di acquisto (€) — il prezzo di vendita si calcola da questo
        <input className="in" value={costEuro} onChange={(e) => setCostEuro(e.target.value)} placeholder="es. 60.00" />
      </label>

      {isToreca ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Regime IVA ordinario (prodotto importato da Toreca).
        </p>
      ) : (
        <AdminVatRegimeSelect value={vatRegime} onChange={setVatRegime} />
      )}

      {costCentsNow != null ? (
        <label className="check">
          <input type="checkbox" checked={priceManual} onChange={(e) => setPriceManual(e.target.checked)} />
          Prezzo fisso a mano (non calcolato dal costo)
        </label>
      ) : null}

      {costCentsNow != null && !priceManual ? (
        <AdminAutoPrice
          costCents={costCentsNow}
          regime={isToreca ? "ORDINARY" : vatRegime}
          vatRateBps={product.vatRateBps}
          costIncludesVat={product.costVatTreatment === "GROSS_WITH_VAT"}
        />
      ) : (
        <label className="fl">
          Prezzo di vendita (€, IVA inclusa) — senza costo si inserisce a mano; vuoto = non in vendita
          <input className="in" value={priceEuro} onChange={(e) => setPriceEuro(e.target.value)} placeholder="es. 89.90" />
        </label>
      )}

      <label className="fl">
        Prezzo rivenditore (€, IVA inclusa) — opzionale, visibile solo ai rivenditori approvati
        <input className="in" value={resellerPriceEuro} onChange={(e) => setResellerPriceEuro(e.target.value)} placeholder="es. 72.00" />
      </label>

      <AdminResellerTiersEditor value={tiers} onChange={setTiers} />

      {JP_CATEGORIES.has(category) && type === "Booster box" ? (
        <>
          <label className="fl">
            Prezzo senza pellicola (€) — opzionale, vuoto = non disponibile in questa confezione
            <input className="in" value={noWrapPriceEuro} onChange={(e) => setNoWrapPriceEuro(e.target.value)} placeholder="es. 84.90" />
          </label>

          <label className="fl">
            Prezzo danneggiato (€) — opzionale, vuoto = non disponibile in questa confezione
            <input className="in" value={damagedPriceEuro} onChange={(e) => setDamagedPriceEuro(e.target.value)} placeholder="es. 79.90" />
          </label>
        </>
      ) : null}

      <AdminVariantsEditor value={variants} onChange={setVariants} mainLabel={type === "__altro__" ? customType : type} />


      <label className="fl">
        Quantità in stock (vuoto = non tracciata)
        <input className="in" value={stockQty} onChange={(e) => setStockQty(e.target.value)} placeholder="es. 12, oppure vuoto" />
      </label>

      <label className="fl">
        Peso di una confezione (grammi) — per l&apos;etichetta di spedizione BRT
        <input className="in" value={weightGrams} onChange={(e) => setWeightGrams(e.target.value)} placeholder="es. 350" />
      </label>

      <label className="check">
        <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
        Pubblicato (visibile ai clienti)
      </label>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn btn-dark" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
          {saving ? "Salvataggio…" : "Salva modifiche"}
        </button>
        <button type="button" onClick={handleArchiveToggle} disabled={saving} className="btn btn-line btn-sm">
          {product.archived ? "Riattiva prodotto" : "Archivia prodotto"}
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="btn btn-sm"
          style={{ background: "transparent", border: "1px solid #B33", color: "#E55" }}
        >
          {deleting ? "Eliminazione…" : "Elimina prodotto"}
        </button>
      </div>
    </form>
  );
}

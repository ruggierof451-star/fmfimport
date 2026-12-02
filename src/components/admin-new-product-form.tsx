"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createProductAction } from "@/lib/admin-actions";
import { ImageUploadField } from "@/components/image-upload-field";
import { AdminGalleryField } from "@/components/admin-gallery-field";
import { AdminAutoPrice, AdminVatRegimeSelect } from "@/components/admin-auto-price";
import { AdminVariantsEditor, variantsPayload, type VariantDraft } from "@/components/admin-variants-editor";
import { AdminResellerTiersEditor, tiersPayload, type TierDraft } from "@/components/admin-reseller-tiers-editor";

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

export function AdminNewProductForm({ existingTypes = [] }: { existingTypes?: string[] }) {
  const router = useRouter();
  const typeOptions = Array.from(new Set([...DEFAULT_TYPES, ...existingTypes])).sort((a, b) => a.localeCompare(b, "it"));
  const [name, setName] = useState("");
  const [category, setCategory] = useState("pokemon-jp");
  const [productSetName, setProductSetName] = useState("");
  const [type, setType] = useState("Booster box");
  const [customType, setCustomType] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [extraImages, setExtraImages] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [priceEuro, setPriceEuro] = useState("");
  const [resellerPriceEuro, setResellerPriceEuro] = useState("");
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [tiers, setTiers] = useState<TierDraft[]>([]);
  const [noWrapPriceEuro, setNoWrapPriceEuro] = useState("");
  const [damagedPriceEuro, setDamagedPriceEuro] = useState("");
  const [costEuro, setCostEuro] = useState("");
  const [vatRegime, setVatRegime] = useState<"ORDINARY" | "MARGIN">("MARGIN");
  const [priceManual, setPriceManual] = useState(false);
  const costCentsNow = toCents(costEuro);
  const [stockQty, setStockQty] = useState("");
  const [weightGrams, setWeightGrams] = useState("");
  const [published, setPublished] = useState(true);
  const [isNew, setIsNew] = useState(false);
  const [isPreorder, setIsPreorder] = useState(false);
  const [preorderReleaseInfo, setPreorderReleaseInfo] = useState("");
  const [heroFeatured, setHeroFeatured] = useState(false);
  const [onOrder, setOnOrder] = useState(false);
  const [game, setGame] = useState<GameValue>("POKEMON");
  const [language, setLanguage] = useState<"IT" | "JP" | "CN" | "KR" | "EN">("JP");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  function toCents(euro: string): number | null {
    return euro.trim() === "" ? null : Math.round(parseFloat(euro.replace(",", ".")) * 100);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !productSetName.trim() || !type.trim()) {
      setMessage("Nome, nome set e tipo sono obbligatori.");
      return;
    }
    const finalType = type === "__altro__" ? customType.trim() : type;
    if (!finalType) {
      setMessage("Specifica il tipo di prodotto.");
      return;
    }
    const variantsResult = variantsPayload(variants);
    if (!variantsResult.ok) {
      setMessage(variantsResult.error);
      return;
    }
    const tiersResult = tiersPayload(tiers);
    if (!tiersResult.ok) {
      setMessage(tiersResult.error);
      return;
    }
    setSaving(true);
    setMessage("");
    const result = await createProductAction({
      name: name.trim(),
      category: category as Parameters<typeof createProductAction>[0]["category"],
      game: SINGLE_CARD_CATEGORIES.has(category) ? game : undefined,
      heroFeatured,
      onOrder,
      language: FREE_LANGUAGE_CATEGORIES.has(category) ? language : undefined,
      setName: productSetName.trim(),
      type: finalType,
      imageUrl: imageUrl.trim() === "" ? null : imageUrl.trim(),
      extraImages,
      description: description.trim() === "" ? null : description,
      priceCents: toCents(priceEuro),
      resellerPriceCents: toCents(resellerPriceEuro),
      supplierCostCents: toCents(costEuro),
      vatRegime,
      priceManual: costCentsNow != null && priceManual,
      stockQty: stockQty.trim() === "" ? null : parseInt(stockQty, 10),
      weightGrams: weightGrams.trim() === "" ? null : parseInt(weightGrams, 10),
      published,
      isNew,
      isPreorder,
      preorderReleaseInfo: isPreorder && preorderReleaseInfo.trim() !== "" ? preorderReleaseInfo.trim() : null,
      noWrapPriceCents: JP_CATEGORIES.has(category) && type === "Booster box" ? toCents(noWrapPriceEuro) : null,
      damagedPriceCents: JP_CATEGORIES.has(category) && type === "Booster box" ? toCents(damagedPriceEuro) : null,
      variants: variantsResult.variants,
      resellerTiers: tiersResult.tiers,
    });
    setSaving(false);
    if (result.ok && result.id) {
      router.push(`/admin/prodotti/${result.id}`);
    } else {
      setMessage(result.error ?? "Errore durante la creazione.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="admin-card" style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 560 }}>
      {message ? <div className="alert err">{message}</div> : null}

      <label className="fl">
        Nome prodotto *
        <input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Scarlet &amp; Violet Booster Box" />
      </label>

      <label className="fl">
        Categoria *
        <select className="in" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <label className="fl">
        Nome set *
        <input className="in" value={productSetName} onChange={(e) => setProductSetName(e.target.value)} placeholder="es. Scarlet &amp; Violet" />
      </label>

      <label className="fl">
        Tipo *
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

      <label className="fl">
        Costo di acquisto (€) — il prezzo di vendita si calcola da questo
        <input className="in" value={costEuro} onChange={(e) => setCostEuro(e.target.value)} placeholder="es. 60.00" />
      </label>

      <AdminVatRegimeSelect value={vatRegime} onChange={setVatRegime} />

      {costCentsNow != null ? (
        <label className="check">
          <input type="checkbox" checked={priceManual} onChange={(e) => setPriceManual(e.target.checked)} />
          Prezzo fisso a mano (non calcolato dal costo)
        </label>
      ) : null}

      {costCentsNow != null && !priceManual ? (
        <AdminAutoPrice costCents={costCentsNow} regime={vatRegime} />
      ) : (
        <label className="fl">
          Prezzo di vendita (€, IVA inclusa) — senza costo si inserisce a mano; vuoto = non in vendita
          <input className="in" value={priceEuro} onChange={(e) => setPriceEuro(e.target.value)} placeholder="es. 89.90" />
        </label>
      )}

      <label className="fl">
        Prezzo rivenditore (€, IVA inclusa) — opzionale
        <input className="in" value={resellerPriceEuro} onChange={(e) => setResellerPriceEuro(e.target.value)} placeholder="es. 72.00" />
      </label>

      <AdminResellerTiersEditor value={tiers} onChange={setTiers} />

      {JP_CATEGORIES.has(category) && type === "Booster box" ? (
        <>
          <label className="fl">
            Prezzo senza pellicola (€, IVA inclusa) — opzionale, vuoto = non in vendita in questa confezione
            <input className="in" value={noWrapPriceEuro} onChange={(e) => setNoWrapPriceEuro(e.target.value)} placeholder="es. 79.90" />
          </label>
          <label className="fl">
            Prezzo danneggiato (€, IVA inclusa) — opzionale, vuoto = non in vendita in questa confezione
            <input className="in" value={damagedPriceEuro} onChange={(e) => setDamagedPriceEuro(e.target.value)} placeholder="es. 69.90" />
          </label>
        </>
      ) : null}

      <AdminVariantsEditor value={variants} onChange={setVariants} mainLabel={type === "__altro__" ? customType : type} />


      <label className="fl">
        Quantità in stock
        <input className="in" value={stockQty} onChange={(e) => setStockQty(e.target.value)} placeholder="es. 12, oppure vuoto" />
      </label>

      <label className="fl">
        Peso di una confezione (grammi) — per l&apos;etichetta di spedizione BRT
        <input className="in" value={weightGrams} onChange={(e) => setWeightGrams(e.target.value)} placeholder="es. 350" />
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
        <input type="checkbox" checked={isPreorder} onChange={(e) => setIsPreorder(e.target.checked)} />
        Preordine (prodotto in arrivo, mostrato nella sezione Preordini)
      </label>
      {isPreorder ? (
        <label className="fl">
          Data di uscita (mostrata al cliente, es. &quot;Marzo 2026&quot; o &quot;15/03/2026&quot;)
          <input className="in" value={preorderReleaseInfo} onChange={(e) => setPreorderReleaseInfo(e.target.value)} placeholder="Es. Marzo 2026" />
        </label>
      ) : null}

      <label className="check">
        <input type="checkbox" checked={heroFeatured} onChange={(e) => setHeroFeatured(e.target.checked)} />
        Mostra nella vetrina a ruota in cima alla home (massimo 3 prodotti)
      </label>

      <label className="check">
        <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
        Pubblicato (visibile ai clienti)
      </label>

      <button className="btn btn-dark" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
        {saving ? "Creazione…" : "Crea prodotto"}
      </button>
    </form>
  );
}

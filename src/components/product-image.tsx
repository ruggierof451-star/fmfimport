import { ProductArt } from "@/components/product-art";
import { ImageFade } from "@/components/image-fade";
import { cutoutUrlIfReady } from "@/lib/image-cutout";
import { isOptimizableImage } from "@/lib/image-host";
import { displayImageUrl } from "@/lib/blob-image";
import type { ArtInput } from "@/lib/product-art";

/**
 * Foto di un prodotto. Se esiste il ritaglio senza sfondo lo usa, altrimenti la foto
 * originale; se non c'è nessuna foto mostra l'illustrazione generata.
 *
 * Le immagini vengono sempre ridimensionate da Next per lo schermo di chi guarda
 * (vedi isOptimizableImage): su telefono si scarica una miniatura, non la foto intera.
 * Mentre la foto si carica si vede un effetto "caricamento" (vedi ImageFade).
 */
export function ProductImage({
  product,
  alt,
  sizes,
  priority,
  eager,
  main,
}: {
  product: ArtInput & { imageUrl: string | null; slug: string };
  alt: string;
  sizes: string;
  priority?: boolean;
  eager?: boolean;
  /**
   * Foto principale della scheda prodotto. Le foto caricate dall'admin sono già ridotte e
   * compresse al caricamento: servirle così com'è evita il passaggio dall'ottimizzatore di
   * Next, che alla prima apertura (non ancora in cache) ritardava la foto.
   */
  main?: boolean;
}) {
  if (!product.imageUrl) return <ProductArt product={product} />;

  const cutoutUrl = cutoutUrlIfReady(product.slug);
  const src = cutoutUrl ?? displayImageUrl(product.imageUrl);
  const unoptimized = !isOptimizableImage(src) || (main === true && src.startsWith("/immagini/"));

  return (
    <ImageFade
      src={src}
      alt={alt}
      sizes={sizes}
      quality={65}
      priority={priority}
      eager={eager}
      unoptimized={unoptimized}
      pad={Boolean(cutoutUrl)}
    />
  );
}

import { prisma } from "@/lib/prisma";

/**
 * Quando la foto di un prodotto viene sostituita (nuovo upload, "togli sfondo", editing
 * manuale), il vecchio indirizzo smette di essere usato ma la riga binaria in
 * UploadedImage restava nel database per sempre: nessun punto del codice la cancellava.
 * Questa funzione va chiamata con i VECCHI indirizzi immagine di un prodotto dopo un
 * salvataggio che li ha sostituiti: cancella solo le foto "/immagini/<id>" che non sono
 * più referenziate da NESSUN prodotto (imageUrl o extraImages), per sicurezza.
 */
export async function cleanupOrphanedUploadedImages(oldUrls: (string | null | undefined)[]): Promise<void> {
  const ids = Array.from(
    new Set(
      oldUrls
        .filter((u): u is string => typeof u === "string" && u.startsWith("/immagini/"))
        .map((u) => u.slice("/immagini/".length))
        .filter(Boolean)
    )
  );
  if (!ids.length) return;

  for (const id of ids) {
    const url = `/immagini/${id}`;
    const stillUsed = await prisma.product.findFirst({
      where: { OR: [{ imageUrl: url }, { extraImages: { has: url } }] },
      select: { id: true },
    });
    if (stillUsed) continue;
    await prisma.uploadedImage.delete({ where: { id } }).catch(() => {
      // già cancellata o mai esistita: non critico
    });
  }
}

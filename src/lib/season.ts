/**
 * Periodo natalizio: dall'1 dicembre al 6 gennaio (Epifania). In questo intervallo il sito
 * mostra i dettagli a tema (nevicata leggera, topbar festiva); fuori da queste date tutto
 * torna normale da solo, senza bisogno di toccare il codice.
 *
 * Calcolato sul fuso orario italiano, così il passaggio avviene a mezzanotte in Italia e
 * non all'ora del server.
 */
export function isHolidaySeason(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  if (month === 12) return true; // tutto dicembre
  if (month === 1 && day <= 6) return true; // fino all'Epifania
  return false;
}

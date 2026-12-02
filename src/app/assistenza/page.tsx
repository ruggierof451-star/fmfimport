import { DEFAULT_OG_IMAGE } from "@/lib/site";
import Link from "next/link";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ContactForm } from "@/components/contact-form";
import { CopyEmailButton } from "@/components/copy-email-button";
import { getPricingSettings } from "@/lib/settings";
import { formatEuro } from "@/lib/pricing";

export const metadata = {
  title: "Centro assistenza",
  description:
    "Assistenza clienti FMF Cards: risposte su ordini, spedizioni, resi e pagamenti.",
  alternates: { canonical: "/assistenza" },
  openGraph: { url: "/assistenza", title: "Centro assistenza · FMF Cards", images: [DEFAULT_OG_IMAGE] },
};

export default async function AssistenzaPage() {
  const settings = await getPricingSettings();
  const faqs: [string, string][] = [
    ["I prodotti sono originali?", "Sì. Vendiamo solo prodotti ufficiali e sigillati, acquistati da distribuzione autorizzata."],
    ["Devo registrarmi o avere la partita IVA?", "No. I prezzi sono visibili a tutti e puoi comprare come ospite. La fattura è riservata ai rivenditori registrati e approvati tramite \"Lavora con noi\"."],
    [
      "I prezzi sono uguali per tutti?",
      "Il listino in scheda è visibile a tutti ed è lo stesso per ogni cliente privato. I rivenditori registrati e approvati con partita IVA hanno invece sconti dedicati: vedi la pagina Lavora con noi.",
    ],
    [
      "Quanto costa la spedizione?",
      `È gratuita per ordini da ${formatEuro(settings.freeShippingThresholdCents)} in su. Sotto questa soglia il costo è indicato nel carrello prima del pagamento.`,
    ],
    [
      "Cosa succede se ordino prodotti d'importazione e prodotti in magazzino insieme?",
      "La spedizione verso di te è unica: aspettiamo di ricevere la merce ordinata in importazione e spediamo tutto insieme, in un solo pacco con un solo tracking. Al costo di spedizione si aggiungono le spese di importazione (una sola volta per ordine, in base al peso). Sopra la soglia di spedizione gratuita non paghi la spedizione, ma restano dovute le spese di importazione.",
    ],
    ["Che differenza c'è tra giapponese, cinese e coreano?", "Sono tutte carte ufficiali. Cambiano la lingua, la composizione delle buste e spesso il prezzo. In ogni scheda trovi la lingua indicata chiaramente."],
    ["Posso restituire un prodotto?", "Sì. Se acquisti come privato hai 14 giorni dalla consegna per il diritto di recesso, senza dover dare motivazioni. Se invece il prodotto arriva danneggiato o manca dalla confezione, segnalacelo entro 7 giorni e provvediamo noi, senza spese a tuo carico. Trovi i dettagli nella pagina Resi e recesso."],
  ];

  return (
    <>
      <Header activeKey="assistenza" />
      <main className="wrap page" style={{ gap: 28 }}>
        <div>
          <span className="eyebrow">Assistenza</span>
          <h1 style={{ fontSize: "clamp(26px,3vw,34px)", fontWeight: 500, marginTop: 6 }}>Come possiamo aiutarti?</h1>
        </div>
        <div className="two">
          <div className="a">
            <h2 style={{ fontSize: 22, fontWeight: 500 }}>Domande frequenti</h2>
            {faqs.map(([q, a]) => (
              <details className="faq" key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <div className="b" style={{ position: "static", display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="box">
              <h2>Scrivici</h2>
              <p className="muted" style={{ margin: 0 }}>
                Per lo stato di un ordine, resi o domande sui prodotti, compila il modulo: la richiesta arriva
                direttamente a noi.
              </p>
              <ContactForm />
            </div>
            <div className="box" style={{ gap: 8 }}>
              <h2>Altri contatti</h2>
              <p style={{ margin: 0 }}>Email: fmfcardssrls@gmail.com</p>
              <div>
                <CopyEmailButton email="fmfcardssrls@gmail.com" />
              </div>
              <p className="muted" style={{ margin: 0 }}>
                Rispondiamo dal martedì al venerdì, dalle 8:00 alle 19:00.
              </p>
              <Link href="/lavora-con-noi" style={{ fontSize: 14 }}>
                Sei un negozio o un rivenditore? Scopri come lavorare con noi →
              </Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

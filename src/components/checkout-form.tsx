"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart-context";
import { ShipBar } from "@/components/cart-drawer";
import { CouponField } from "@/components/coupon-field";
import { formatEuro } from "@/lib/pricing";
import { ITALIAN_PROVINCES } from "@/lib/italian-provinces";
import { isNewsletterSubscribedAction } from "@/lib/newsletter-actions";
import { PudoPicker } from "@/components/pudo-picker";
import { centsToEuro, trackMeta } from "@/lib/meta-pixel";
import type { PudoPoint } from "@/lib/brt-pudo";

type Errors = Record<string, string>;

export interface CheckoutPrefill {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  province?: string;
  companyName?: string;
  vatNumber?: string;
  sdiCode?: string;
}

export function CheckoutForm({
  invoiceVatRateBps,
  prefill,
  isReseller,
  isLoggedIn,
  initialNewsletterSubscribed,
}: {
  invoiceVatRateBps: number;
  prefill?: CheckoutPrefill;
  isReseller?: boolean;
  isLoggedIn?: boolean;
  /** true se chi sta pagando (account loggato) è già iscritto alla newsletter: non si
   * rimostra la casella "voglio ricevere offerte" a chi l'ha già spuntata una volta. */
  initialNewsletterSubscribed?: boolean;
}) {
  const { items, quote, clearCart, couponCode } = useCart();

  const [email, setEmail] = useState(prefill?.email ?? "");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  const [firstName, setFirstName] = useState(prefill?.firstName ?? "");
  const [lastName, setLastName] = useState(prefill?.lastName ?? "");
  const [street, setStreet] = useState(prefill?.street ?? "");
  const [postalCode, setPostalCode] = useState(prefill?.postalCode ?? "");
  const [city, setCity] = useState(prefill?.city ?? "");
  const [province, setProvince] = useState(prefill?.province ?? "");
  const [deliveryMethod, setDeliveryMethod] = useState<"HOME" | "PUDO">("HOME");
  const [selectedPudo, setSelectedPudo] = useState<PudoPoint | null>(null);
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [companyName, setCompanyName] = useState(prefill?.companyName ?? "");
  const [vatNumber, setVatNumber] = useState(prefill?.vatNumber ?? "");
  const [sdiCode, setSdiCode] = useState(prefill?.sdiCode ?? "");
  const [payment, setPayment] = useState<"CARD" | "BANK_TRANSFER">("CARD");
  const [terms, setTerms] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [newsletterAlreadySubscribed, setNewsletterAlreadySubscribed] = useState(!!initialNewsletterSubscribed);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  // Non ripropone la casella "voglio ricevere offerte" a chi è già iscritto: per un account
  // loggato lo sappiamo subito dal server, per un ospite lo si scopre solo appena scrive
  // un'email valida (richiesta leggera, con un piccolo ritardo per non controllare ad ogni
  // tasto premuto).
  useEffect(() => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      isNewsletterSubscribedAction(email).then((subscribed) => {
        if (!cancelled) setNewsletterAlreadySubscribed(subscribed);
      });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [email]);

  // Meta: InitiateCheckout una sola volta, appena il riepilogo del carrello è pronto.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !quote || quote.lines.length === 0) return;
    checkoutTracked.current = true;
    trackMeta("InitiateCheckout", {
      content_ids: quote.lines.map((l) => l.productId),
      content_type: "product",
      contents: quote.lines.map((l) => ({ id: l.productId, quantity: l.quantity })),
      num_items: quote.lines.reduce((a, l) => a + l.quantity, 0),
      currency: "EUR",
      value: centsToEuro(quote.totals.totalCents),
    });
  }, [quote]);

  if (items.length === 0) {
    return (
      <main className="wrap page">
        <div className="empty">
          <b>Il carrello è vuoto</b>
          <p>Aggiungi almeno un prodotto per procedere.</p>
          <Link className="btn btn-dark btn-sm" href="/">
            Vai al catalogo
          </Link>
        </div>
      </main>
    );
  }

  // Limiti del corriere (BRT): il modulo valida qui PRIMA di spedire, così un indirizzo
  // troppo lungo o un CAP non valido si segnalano subito invece di far fallire la
  // generazione dell'etichetta a ordine già pagato.
  function validate(): Errors {
    const e: Errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "Inserisci un'email valida.";
    if (phone.trim().length < 5) e.tel = "Inserisci un numero di telefono valido.";
    else if (phone.trim().length > 16) e.tel = "Numero di telefono troppo lungo (massimo 16 caratteri).";
    if (!firstName.trim()) e.nome = "Campo obbligatorio.";
    if (!lastName.trim()) e.cognome = "Campo obbligatorio.";
    if (`${firstName.trim()} ${lastName.trim()}`.trim().length > 35) {
      e.cognome = "Nome e cognome insieme non possono superare 35 caratteri.";
    }
    if (deliveryMethod === "PUDO") {
      if (!selectedPudo) e.pudo = "Scegli un punto di ritiro.";
    } else {
      if (!street.trim()) e.indirizzo = "Campo obbligatorio.";
      else if (street.trim().length > 35) e.indirizzo = "Indirizzo troppo lungo (massimo 35 caratteri).";
      if (!/^\d{5}$/.test(postalCode.trim())) e.cap = "CAP non valido (5 cifre).";
      if (!city.trim()) e.citta = "Campo obbligatorio.";
      else if (city.trim().length > 35) e.citta = "Nome città troppo lungo (massimo 35 caratteri).";
      if (!province.trim()) e.prov = "Campo obbligatorio.";
    }
    if (wantsInvoice) {
      if (!companyName.trim()) e.rs = "Campo obbligatorio per la fattura.";
      if (!vatNumber.trim()) e.piva = "Campo obbligatorio per la fattura.";
    }
    if (!terms) e.terms = "Devi accettare le condizioni di vendita per proseguire.";
    return e;
  }

  async function handleSubmit(formEvent: React.FormEvent) {
    formEvent.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;

    setSubmitting(true);
    setServerError("");
    // Per il ritiro in un punto BRT l'indirizzo di spedizione è quello del punto scelto,
    // non quello digitato dal cliente (che serve solo a cercare i punti vicini).
    const shipping =
      deliveryMethod === "PUDO" && selectedPudo
        ? {
            firstName,
            lastName,
            street: `${selectedPudo.street} ${selectedPudo.streetNumber}`.trim(),
            postalCode: selectedPudo.zipCode,
            city: selectedPudo.city,
            province: selectedPudo.province,
            country: "IT",
          }
        : { firstName, lastName, street, postalCode, city, province, country: "IT" };
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          contact: { email, phone },
          shipping,
          pudo: deliveryMethod === "PUDO" && selectedPudo ? { pudoId: selectedPudo.pudoId, pudoName: selectedPudo.name } : undefined,
          invoice: wantsInvoice ? { requested: true, companyName, vatNumber, sdiCode } : { requested: false },
          paymentMethod: payment,
          acceptedTerms: true,
          newsletter,
          couponCode: couponCode || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.problems ? data.problems.join(" ") : data.error ?? "Si è verificato un errore. Riprova.");
        setSubmitting(false);
        return;
      }
      clearCart();
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        window.location.href = data.redirectUrl ?? `/ordine/${data.orderId}`;
      }
    } catch {
      setServerError("Impossibile completare l'ordine. Controlla la connessione e riprova.");
      setSubmitting(false);
    }
  }

  const totals = quote?.totals;
  // IVA già inclusa nel totale, mostrata solo come informazione (non cambia l'importo da pagare).
  const includedVatPreviewCents = totals ? Math.round((totals.totalCents * invoiceVatRateBps) / (10000 + invoiceVatRateBps)) : 0;

  return (
    <main className="wrap page" style={{ gap: 24 }}>
      <h1 style={{ fontSize: "clamp(26px,3vw,34px)", fontWeight: 500 }}>Checkout</h1>
      <form className="two" onSubmit={handleSubmit} noValidate>
        <div className="a">
          {serverError ? (
            <div className="alert err" role="alert">
              {serverError}
            </div>
          ) : null}
          {Object.keys(errors).length ? (
            <div className="alert err" role="alert">
              Controlla i campi evidenziati in rosso.
            </div>
          ) : null}

          <section className="box">
            <div className="step">
              <i>1</i>
              <h2>Contatti</h2>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              {isLoggedIn ? (
                <>
                  Stai acquistando con il tuo account{prefill?.email ? <> (<b>{prefill.email}</b>)</> : null}.
                </>
              ) : (
                <>
                  Acquisti come ospite. <Link href="/account">Hai un account? Accedi</Link>
                </>
              )}
            </p>
            <div className="form">
              <Field label="Email" full error={errors.email} htmlFor="email">
                <input id="email" className={`in ${errors.email ? "bad" : ""}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </Field>
              <Field label="Telefono per il corriere" full error={errors.tel} htmlFor="tel">
                <input id="tel" className={`in ${errors.tel ? "bad" : ""}`} type="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
              </Field>
            </div>
          </section>

          <section className="box">
            <div className="step">
              <i>2</i>
              <h2>Indirizzo di spedizione</h2>
            </div>
            <div className="form">
              <Field label="Nome" error={errors.nome} htmlFor="nome">
                <input id="nome" className={`in ${errors.nome ? "bad" : ""}`} maxLength={34} value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" />
              </Field>
              <Field label="Cognome" error={errors.cognome} htmlFor="cognome">
                <input id="cognome" className={`in ${errors.cognome ? "bad" : ""}`} maxLength={34} value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
              </Field>
              <div className="fl full" style={{ gap: 8 }}>
                <span>Come vuoi ricevere l&apos;ordine?</span>
                <div className="seg" style={{ background: "var(--soft)", alignSelf: "flex-start" }} role="tablist">
                  <button
                    type="button"
                    role="tab"
                    className={deliveryMethod === "HOME" ? "on" : undefined}
                    onClick={() => setDeliveryMethod("HOME")}
                  >
                    Consegna a domicilio
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className={deliveryMethod === "PUDO" ? "on" : undefined}
                    onClick={() => setDeliveryMethod("PUDO")}
                  >
                    Ritira in un punto BRT
                  </button>
                </div>
              </div>
              {deliveryMethod === "PUDO" ? (
                <div className="full" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <PudoPicker defaultCity={city} defaultZip={postalCode} selected={selectedPudo} onSelect={setSelectedPudo} />
                  {errors.pudo ? (
                    <span className="err" style={{ fontSize: 13 }}>
                      {errors.pudo}
                    </span>
                  ) : null}
                </div>
              ) : (
                <>
                  <Field label="Indirizzo e numero civico" full error={errors.indirizzo} htmlFor="indirizzo">
                    <input id="indirizzo" className={`in ${errors.indirizzo ? "bad" : ""}`} maxLength={35} value={street} onChange={(e) => setStreet(e.target.value)} autoComplete="street-address" />
                  </Field>
                  <Field label="CAP" error={errors.cap} htmlFor="cap">
                    <input
                      id="cap"
                      className={`in ${errors.cap ? "bad" : ""}`}
                      inputMode="numeric"
                      maxLength={5}
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ""))}
                      autoComplete="postal-code"
                    />
                  </Field>
                  <Field label="Città" error={errors.citta} htmlFor="citta">
                    <input id="citta" className={`in ${errors.citta ? "bad" : ""}`} maxLength={35} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                  </Field>
                  <Field label="Provincia" error={errors.prov} htmlFor="prov">
                    <select id="prov" className={`in ${errors.prov ? "bad" : ""}`} value={province} onChange={(e) => setProvince(e.target.value)} autoComplete="address-level1">
                      <option value="">Seleziona…</option>
                      {ITALIAN_PROVINCES.map((p) => (
                        <option key={p.sigla} value={p.sigla}>
                          {p.name} ({p.sigla})
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
              <label className="fl" htmlFor="paese">
                Paese
                <select className="in" id="paese" disabled>
                  <option>Italia</option>
                </select>
              </label>
            </div>
            {isReseller ? (
              <>
                <label className="check">
                  <input type="checkbox" checked={wantsInvoice} onChange={(e) => setWantsInvoice(e.target.checked)} />
                  Voglio la fattura (azienda o partita IVA)
                </label>
                {wantsInvoice ? (
                  <div className="alert info" style={{ marginTop: -4 }}>
                    I prezzi del sito sono già IVA inclusa ({(invoiceVatRateBps / 100).toLocaleString("it-IT")}%): la
                    fattura non aggiunge alcun supplemento, riporta solo l&apos;IVA già compresa nel totale.
                  </div>
                ) : null}
                {wantsInvoice ? (
                  <div className="form">
                    <Field label="Ragione sociale" full error={errors.rs} htmlFor="rs">
                      <input id="rs" className={`in ${errors.rs ? "bad" : ""}`} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
                    </Field>
                    <Field label="Partita IVA" error={errors.piva} htmlFor="piva">
                      <input id="piva" className={`in ${errors.piva ? "bad" : ""}`} value={vatNumber} onChange={(e) => setVatNumber(e.target.value)} />
                    </Field>
                    <Field label="Codice SDI o PEC" htmlFor="sdi">
                      <input id="sdi" className="in" value={sdiCode} onChange={(e) => setSdiCode(e.target.value)} />
                    </Field>
                  </div>
                ) : null}
              </>
            ) : null}
          </section>

          <section className="box">
            <div className="step">
              <i>3</i>
              <h2>Pagamento</h2>
            </div>
            <label className="opt">
              <input type="radio" name="pay" checked={payment === "CARD"} onChange={() => setPayment("CARD")} />
              <span>
                <b>Carta di credito/debito</b>
                <br />
                <span className="muted" style={{ fontSize: 14 }}>
                  Pagamento sicuro tramite Stripe. Al passo successivo vieni portato su una pagina Stripe per
                  inserire i dati della carta; la spedizione parte appena il pagamento è confermato.
                </span>
              </span>
            </label>
            <label className="opt">
              <input type="radio" name="pay" checked={payment === "BANK_TRANSFER"} onChange={() => setPayment("BANK_TRANSFER")} />
              <span>
                <b>Bonifico bancario</b>
                <br />
                <span className="muted" style={{ fontSize: 14 }}>
                  Ricevi l&apos;IBAN via email dopo la conferma dell&apos;ordine. La spedizione parte alla ricezione
                  del bonifico.
                </span>
              </span>
            </label>
          </section>

          <label className="check">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            Ho letto e accetto le <Link href="/condizioni">condizioni di vendita</Link> e l&apos;
            <Link href="/privacy">informativa privacy</Link>.
          </label>
          {newsletterAlreadySubscribed ? null : (
            <label className="check">
              <input type="checkbox" checked={newsletter} onChange={(e) => setNewsletter(e.target.checked)} />
              Voglio ricevere offerte e novità via email (facoltativo, puoi disiscriverti quando vuoi).
            </label>
          )}
          {errors.terms ? (
            <span className="err" style={{ fontSize: 13, fontWeight: 600 }}>
              {errors.terms}
            </span>
          ) : null}
        </div>

        <div className="b">
          <div className="sum">
            <b style={{ fontSize: 17 }}>Riepilogo</b>
            {quote?.lines.map((line) => (
              <div className="r" key={line.productId} style={{ fontSize: 14 }}>
                <span style={{ minWidth: 0 }}>
                  {line.quantity} × {line.name}
                </span>
                <span>{formatEuro(line.lineTotalCents)}</span>
              </div>
            ))}
            <CouponField />
            {totals ? (
              <>
                {totals.hasNormalShipment ? (
                  <ShipBar
                    missing={totals.freeShippingRemainderCents}
                    pct={Math.min(100, (totals.subtotalCents / Math.max(1, totals.subtotalCents + totals.freeShippingRemainderCents)) * 100)}
                  />
                ) : null}
                {totals.discountCents > 0 ? (
                  <div className="r ok">
                    <span>Sconto</span>
                    <span>−{formatEuro(totals.discountCents)}</span>
                  </div>
                ) : null}
                <div className="r">
                  <span>Spedizione</span>
                  <span>{totals.shippingCents ? formatEuro(totals.shippingCents) : <b className="ok">Gratis</b>}</span>
                </div>
                {totals.hasImportShipment ? (
                  <div className="r">
                    <span>Spese di importazione</span>
                    <span>{totals.importFeeCents ? formatEuro(totals.importFeeCents) : <b className="ok">Gratis</b>}</span>
                  </div>
                ) : null}
                <div className="r t">
                  <span>Totale</span>
                  <span>{formatEuro(totals.totalCents)}</span>
                </div>
                <span className="muted" style={{ fontSize: 13 }}>
                  Prezzi IVA inclusa ({(invoiceVatRateBps / 100).toLocaleString("it-IT")}% = {formatEuro(includedVatPreviewCents)}).
                </span>
                <button type="submit" className="btn btn-gold" disabled={submitting}>
                  {submitting
                    ? payment === "CARD"
                      ? "Reindirizzamento a Stripe…"
                      : "Invio in corso…"
                    : payment === "CARD"
                    ? `Vai al pagamento · ${formatEuro(totals.totalCents)}`
                    : `Conferma ordine · ${formatEuro(totals.totalCents)}`}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </form>
    </main>
  );
}

function Field({
  label,
  full,
  error,
  htmlFor,
  children,
}: {
  label: string;
  full?: boolean;
  error?: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`fl ${full ? "full" : ""}`} htmlFor={htmlFor}>
      {label}
      {children}
      {error ? <span className="e">{error}</span> : null}
    </label>
  );
}

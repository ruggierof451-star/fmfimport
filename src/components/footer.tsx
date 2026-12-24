import Link from "next/link";
import { CookiePreferencesLink } from "@/components/cookie-consent";
import { Logo } from "@/components/logo";
import { NewsletterForm } from "@/components/newsletter-form";

export function Footer({ transparent }: { transparent?: boolean } = {}) {
  return (
    <footer className={transparent ? "site site-transparent" : "site"}>
      <div className="wrap cols">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <Link href="/" aria-label="FMF Cards" style={{ display: "inline-block" }}>
            <Logo className="footer-logo" />
          </Link>
          <p style={{ margin: 0, fontSize: 14, maxWidth: 290 }}>
            Booster box, display e prodotti sigillati Pokémon, One Piece, Yu-Gi-Oh! e Dragon Ball, in edizione
            italiana e di importazione. Per collezionisti e negozianti.
          </p>
        </div>
        <div>
          <h3>Negozio</h3>
          <nav aria-label="Negozio">
            <Link href="/novita">Novità</Link>
            <Link href="/pokemon-it">Pokémon IT</Link>
            <Link href="/pokemon-jp">Pokémon JP</Link>
            <Link href="/pokemon-cn">Pokémon CN</Link>
            <Link href="/pokemon-kr">Pokémon KR</Link>
            <Link href="/one-piece-jp">One Piece JP</Link>
            <Link href="/one-piece-cn">One Piece CN</Link>
            <Link href="/altri-tcg">Altri TCG</Link>
            <Link href="/carte-singole">Carte singole</Link>
            <Link href="/preordini">Preordini</Link>
            <Link href="/lista-desideri">Lista desideri</Link>
          </nav>
        </div>
        <div>
          <h3>Azienda</h3>
          <nav aria-label="Azienda">
            <Link href="/chi-siamo">Chi siamo</Link>
            <Link href="/come-funziona">Come funziona</Link>
            <Link href="/lavora-con-noi">Lavora con noi</Link>
            <Link href="/assistenza">Centro assistenza</Link>
            <Link href="/contatti">Contatti</Link>
          </nav>
        </div>
        <div>
          <h3>Informazioni</h3>
          <nav aria-label="Informazioni legali">
            <Link href="/spedizioni">Spedizioni</Link>
            <Link href="/resi">Resi e recesso</Link>
            <Link href="/condizioni">Condizioni di vendita</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/cookie">Cookie</Link>
            <CookiePreferencesLink />
          </nav>
          <p style={{ fontSize: 13, margin: "14px 0 0" }}>Pagamenti: carta (Stripe), bonifico bancario</p>
        </div>
      </div>
      <div className="wrap">
        <NewsletterForm />
      </div>
      <div className="legal">
        <div className="wrap">
          <span>
            © 2026 FMF Cards · FMF Cards S.R.L.S. · P.IVA 11105221219 · Traversa Garibaldi 24, 80040 Striano (NA), Italia
          </span>
          <span style={{ maxWidth: 640 }}>
            Pokémon e One Piece sono marchi dei rispettivi titolari. FMF Cards è un rivenditore indipendente.
          </span>
        </div>
      </div>
    </footer>
  );
}

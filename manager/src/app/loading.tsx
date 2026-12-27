/** Mostrato subito mentre una pagina si carica: la navigazione risponde al tocco anche se i dati arrivano dopo. */
export default function Loading() {
  return (
    <div style={{ display: "grid", gap: 12 }} aria-busy="true" aria-label="Caricamento">
      {[90, 160, 160].map((h, i) => <div key={i} className="admin-card" style={{ height: h, background: "linear-gradient(90deg,#eef1f8,#f7f9fd,#eef1f8)", backgroundSize: "200% 100%", animation: "sk 1.2s linear infinite" }} />)}
    </div>
  );
}

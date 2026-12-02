"use client";

import { useState } from "react";
import { searchPudoPointsAction, type PudoPoint } from "@/lib/brt-pudo";

const DAY_LABEL: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 7: "Dom" };

function hoursSummary(hours: PudoPoint["hours"]): string {
  if (!hours.length) return "";
  const byDay = new Map<number, string[]>();
  for (const h of hours) {
    const list = byDay.get(h.dayOfWeek) ?? [];
    list.push(`${h.openTime}-${h.closeTime}`);
    byDay.set(h.dayOfWeek, list);
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, ranges]) => `${DAY_LABEL[day] ?? day} ${ranges.join(", ")}`)
    .join(" · ");
}

/**
 * Ricerca e scelta di un punto di ritiro BRT (PUDO/locker) per città e CAP. Il risultato
 * scelto (PudoPoint) va passato al checkout, che ne userà l'indirizzo come destinazione
 * reale della spedizione.
 */
export function PudoPicker({
  defaultCity,
  defaultZip,
  selected,
  onSelect,
}: {
  defaultCity: string;
  defaultZip: string;
  selected: PudoPoint | null;
  onSelect: (p: PudoPoint | null) => void;
}) {
  const [city, setCity] = useState(defaultCity);
  const [zip, setZip] = useState(defaultZip);
  const [points, setPoints] = useState<PudoPoint[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setLoading(true);
    setError("");
    setPoints(null);
    const res = await searchPudoPointsAction({ city, zipCode: zip });
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? "Nessun punto trovato.");
      return;
    }
    setPoints(res.points);
  }

  if (selected) {
    return (
      <div className="box" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <b>{selected.name}</b>
        <span className="muted" style={{ fontSize: 14 }}>
          {selected.street} {selected.streetNumber}, {selected.zipCode} {selected.city} ({selected.province})
        </span>
        {selected.hours.length ? (
          <span className="muted" style={{ fontSize: 13 }}>
            {hoursSummary(selected.hours)}
          </span>
        ) : null}
        <button type="button" className="btn btn-line btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => onSelect(null)}>
          Cambia punto di ritiro
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input className="in" style={{ flex: "2 1 160px" }} placeholder="Città" value={city} onChange={(e) => setCity(e.target.value)} />
        <input
          className="in"
          style={{ flex: "1 1 100px" }}
          placeholder="CAP"
          inputMode="numeric"
          maxLength={5}
          value={zip}
          onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
        />
        <button type="button" className="btn btn-dark btn-sm" disabled={loading} onClick={search}>
          {loading ? "Cerco…" : "Cerca punti di ritiro"}
        </button>
      </div>
      {error ? <span className="err" style={{ fontSize: 13 }}>{error}</span> : null}
      {points ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
          {points.map((p) => (
            <button
              key={p.pudoId}
              type="button"
              className="box"
              style={{ textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 4 }}
              onClick={() => onSelect(p)}
            >
              <b>{p.name}</b>
              <span className="muted" style={{ fontSize: 13 }}>
                {p.street} {p.streetNumber}, {p.zipCode} {p.city} ({p.province})
                {p.distanceMeters != null ? ` · ${Math.round(p.distanceMeters)} m` : ""}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

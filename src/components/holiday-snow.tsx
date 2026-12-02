import { isHolidaySeason } from "@/lib/season";

/**
 * Nevicata leggera a tema natalizio. Solo CSS (nessun JavaScript che gira di continuo):
 * ogni fiocco è un piccolo elemento animato dal compositore della GPU, quindi non pesa
 * sullo scorrimento. Non riceve i clic (pointer-events: none), si disattiva da sola per
 * chi ha scelto "riduci animazioni" e compare solo nel periodo natalizio.
 */

// Posizioni/ritardi/velocità fissi (non casuali a ogni render) così l'HTML del server e del
// browser coincidono sempre. 28 fiocchi: abbastanza per l'effetto, pochi per restare leggeri.
const FLAKES = [
  { left: 4, delay: 0.0, dur: 11, size: 10, op: 0.8 },
  { left: 9, delay: 3.2, dur: 14, size: 7, op: 0.6 },
  { left: 14, delay: 1.1, dur: 9, size: 13, op: 0.9 },
  { left: 19, delay: 5.4, dur: 13, size: 8, op: 0.7 },
  { left: 24, delay: 2.0, dur: 10, size: 11, op: 0.85 },
  { left: 29, delay: 6.1, dur: 15, size: 6, op: 0.5 },
  { left: 33, delay: 0.7, dur: 12, size: 12, op: 0.8 },
  { left: 38, delay: 4.3, dur: 9, size: 9, op: 0.7 },
  { left: 43, delay: 1.8, dur: 14, size: 7, op: 0.6 },
  { left: 47, delay: 7.0, dur: 11, size: 13, op: 0.9 },
  { left: 52, delay: 2.6, dur: 10, size: 8, op: 0.7 },
  { left: 57, delay: 5.0, dur: 13, size: 11, op: 0.85 },
  { left: 61, delay: 0.4, dur: 15, size: 6, op: 0.5 },
  { left: 66, delay: 3.7, dur: 9, size: 12, op: 0.8 },
  { left: 71, delay: 6.5, dur: 12, size: 9, op: 0.7 },
  { left: 76, delay: 1.4, dur: 14, size: 7, op: 0.6 },
  { left: 80, delay: 4.8, dur: 10, size: 13, op: 0.9 },
  { left: 85, delay: 2.3, dur: 11, size: 8, op: 0.7 },
  { left: 90, delay: 5.8, dur: 13, size: 11, op: 0.85 },
  { left: 95, delay: 0.9, dur: 9, size: 10, op: 0.8 },
  { left: 7, delay: 8.1, dur: 13, size: 8, op: 0.65 },
  { left: 27, delay: 7.6, dur: 12, size: 10, op: 0.75 },
  { left: 41, delay: 9.0, dur: 10, size: 7, op: 0.6 },
  { left: 55, delay: 8.4, dur: 14, size: 12, op: 0.85 },
  { left: 68, delay: 9.5, dur: 11, size: 9, op: 0.7 },
  { left: 82, delay: 7.9, dur: 13, size: 8, op: 0.65 },
  { left: 92, delay: 8.7, dur: 10, size: 11, op: 0.8 },
  { left: 16, delay: 10.0, dur: 12, size: 9, op: 0.7 },
];

export function HolidaySnow() {
  if (!isHolidaySeason()) return null;
  return (
    <div className="snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="flake"
          style={{
            left: `${f.left}%`,
            fontSize: `${f.size}px`,
            opacity: f.op,
            animationDelay: `${f.delay}s`,
            animationDuration: `${f.dur}s`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Scanner } from "@/components/inv/scanner";
import { CommandButton } from "@/components/inv/forms";
import { associateLineAction, createLiveAction, endLiveAction, fulfillAction, holdLiveAction, releaseAction, resolveExceptionAction } from "@/lib/inventory/actions";

/** Campo articolo: si incolla/digita QR, codice o certificato, oppure si scansiona con la fotocamera (stesso riconoscimento di Scansiona). */
function ScanField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <span style={{ display: "inline-flex", gap: 6 }}>
        <input placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} style={{ height: 36, minWidth: 150 }} />
        <button type="button" className="btn btn-line btn-sm" onClick={() => setOpen((o) => !o)}>{open ? "Chiudi" : "Scansiona"}</button>
      </span>
      {open && <Scanner locations={[]} role="VIEWER" onText={async (t) => { onChange(t); setOpen(false); return "Codice acquisito."; }} />}
    </span>
  );
}

export function LiveStart() {
  const [name, setName] = useState(""); const [room, setRoom] = useState(""); const router = useRouter();
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <input placeholder="Nome LIVE" value={name} onChange={(e) => setName(e.target.value)} style={{ height: 40 }} />
      <input placeholder="room_id (facoltativo)" value={room} onChange={(e) => setRoom(e.target.value)} style={{ height: 40 }} />
      <button className="btn btn-dark btn-sm" onClick={async () => { await createLiveAction({ name, roomId: room }); setName(""); setRoom(""); router.refresh(); }}>Avvia LIVE</button>
    </div>
  );
}
export const LiveEnd = ({ id }: { id: string }) => <CommandButton label="Chiudi LIVE" confirmText="Chiudere la LIVE? Gli esemplari esposti non venduti torneranno disponibili." run={() => endLiveAction(id)} />;
export const LiveHold = ({ liveSessionId }: { liveSessionId: string }) => {
  const [q, setQ] = useState("");
  return (
    <div style={{ display: "flex", gap: 6 }}>
      <ScanField placeholder="QR o codice articolo" value={q} onChange={setQ} />
      <CommandButton label="Riserva" run={() => holdLiveAction({ liveSessionId, skuId: q.trim() })} />
    </div>
  );
};
/** Riga "Da associare": si sceglie la riga e si inserisce/scansiona il codice articolo (QR) da legare SOLO a quella riga. */
export function AssociateRow({ channel, orderRef, lineRef }: { channel: string; orderRef: string; lineRef: string }) {
  const [id, setId] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      <ScanField placeholder="QR o codice articolo" value={id} onChange={setId} />
      <CommandButton label="Associa" run={() => associateLineAction({ channel, orderRef, lineRef, skuId: id.trim() })} />
    </span>
  );
}

/** Pulsanti della coda ordini: sono Client Component perché passano una funzione a CommandButton (un Server Component non può farlo). */
export const FulfillButton = ({ id }: { id: string }) => <CommandButton label="Uscita" run={(key) => fulfillAction({ key, reservationId: id })} />;
export const ReleaseButton = ({ id }: { id: string }) => <CommandButton label="Libera" confirmText="Liberare la prenotazione?" run={(key) => releaseAction({ key, reservationId: id })} />;
export const ResolveButton = ({ id }: { id: string }) => <CommandButton label="Chiudi" run={() => resolveExceptionAction(id)} />;

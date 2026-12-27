"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CommandButton } from "@/components/inv/forms";
import { associateLineAction, createLiveAction, endLiveAction, holdLiveAction } from "@/lib/inventory/actions";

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
      <input placeholder="ID/QR articolo da esporre" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 36 }} />
      <CommandButton label="Riserva" run={() => holdLiveAction({ liveSessionId, skuId: q.trim() })} />
    </div>
  );
};
/** Riga "Da associare": si sceglie la riga e si inserisce/scansiona il codice articolo (QR) da legare SOLO a quella riga. */
export function AssociateRow({ channel, orderRef, lineRef }: { channel: string; orderRef: string; lineRef: string }) {
  const [id, setId] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      <input placeholder="ID articolo" value={id} onChange={(e) => setId(e.target.value)} style={{ height: 34, width: 130 }} />
      <CommandButton label="Associa" run={() => associateLineAction({ channel, orderRef, lineRef, skuId: id.trim() })} />
    </span>
  );
}

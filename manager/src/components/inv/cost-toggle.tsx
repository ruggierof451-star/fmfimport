"use client";
import { useState } from "react";

/** I costi non compaiono finché non vengono mostrati esplicitamente (schermate che possono finire in diretta). */
export function CostToggle({ children }: { children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  return show ? <div>{children}<button className="btn btn-line btn-sm" style={{ marginTop: 8 }} onClick={() => setShow(false)}>Nascondi costi</button></div> : <button className="btn btn-line" onClick={() => setShow(true)}>Mostra lotti e costi</button>;
}

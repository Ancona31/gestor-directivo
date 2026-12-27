import { textoDeCancelada, type CirugiaCancelada } from "@/lib/material/proveedor";

/** Las que se cancelaron: solo cuál era, en gris y sin nada que tocar. */
export function Canceladas({ lista }: { lista: CirugiaCancelada[] }) {
  if (lista.length === 0) return null;
  return (
    <ul role="list" className="prv-canceladas" aria-label="Cirugías canceladas">
      {lista.map((c) => (
        <li key={c.id}>
          <b>{c.paciente}</b>
          <small>{textoDeCancelada(c)}</small>
        </li>
      ))}
    </ul>
  );
}

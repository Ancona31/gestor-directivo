import type { ReactNode } from "react";
import { FilaLista, Icono, Lista, clases } from "@/componentes/ui";
import type { RenglonCirugia } from "@/lib/dominio/censo/egreso-con-cirugia";

/** La cirugía, su sala y su material: lo que se cancela (en rojo), lo que se canceló o lo que regresó (1475). */
export function RenglonesCirugia({
  titulo,
  renglones,
  tono,
}: {
  titulo: ReactNode;
  renglones: readonly RenglonCirugia[];
  tono?: "rojo" | "verde";
}) {
  const color =
    tono === "rojo"
      ? "text-rojo-texto"
      : tono === "verde"
        ? "text-verde-texto"
        : "text-texto-secundario";
  return (
    <section className="flex flex-col gap-2">
      <h3 className={clases("mx-1.5 text-pie font-semibold", color)}>{titulo}</h3>
      <Lista>
        {renglones.map((r) => (
          <FilaLista
            key={r.clave}
            inicio={<Icono nombre={r.icono} tamano={20} className={clases("shrink-0", color)} />}
            titulo={<span className="font-semibold">{r.titulo}</span>}
            detalle={r.detalle}
          />
        ))}
      </Lista>
    </section>
  );
}

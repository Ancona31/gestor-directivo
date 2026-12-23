import { BurbujaIcono, Icono } from "@/componentes/ui";
import type { SenalExtemporanea } from "@/lib/dominio/quirofano/mesa/extemporanea";
import "./extemporanea.css";

/**
 * Señales de lo extemporáneo para que la mesa las pinte (P1/P6): los atributos del chip y la
 * flecha «mover por autorizar». Uso:
 *
 *   const s = senalDeCirugia(c) ?? senalDeBloqueo(espacio, destino);
 *   <span className="mesa-chip" {...datosExtemporaneos(s)}>…{s?.flecha ? <FlechaPorAutorizar senal={s} /> : null}</span>
 *
 * El rayado y el aro ámbar los dibuja `extemporanea.css` (claro y oscuro).
 */
export function datosExtemporaneos(s: SenalExtemporanea | null): Record<`data-${string}`, string> {
  return s ? { "data-extemporanea": s.variante } : {};
}

/** La flecha ámbar de la esquina, con su burbuja («Pidió moverse a …»). */
export function FlechaPorAutorizar({
  senal,
  dentroDeControl = true,
}: {
  senal: SenalExtemporanea;
  dentroDeControl?: boolean;
}) {
  return (
    <BurbujaIcono
      titulo="Por autorizar"
      texto={senal.texto}
      dentroDeControl={dentroDeControl}
      datos={{ "data-flecha-por-autorizar": "" }}
    >
      <span className="mesa-ext-flecha" aria-label={senal.texto}>
        <Icono nombre="flecha-derecha" tamano={12} grosor={2.6} />
      </span>
    </BurbujaIcono>
  );
}

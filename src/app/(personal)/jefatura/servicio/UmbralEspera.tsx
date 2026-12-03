"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { UMBRAL_ESPERA_FABRICA, UMBRALES_ESPERA } from "@/lib/dominio/censo";
import { useCambios } from "../_componentes/useCambios";
import { alertaEsperaCamaAccion } from "./acciones-espera";

/**
 * "Esperando cama": a partir de cuántas horas esperando cama (urgencias o recuperación) se resalta (censo, ficha, Hoy
 * en el piso, entrega y tablero), junto a los demás umbrales de Servicio. Un toque, con aviso y
 * Deshacer. `horas` es el vigente (app.umbral_espera_cama, 0217): el ajuste a mano del jefe, si no
 * el del tipo de hospital (12 h segundo nivel, 8 h tercero), si no 8 h.
 */
export function UmbralEspera({
  horas = UMBRAL_ESPERA_FABRICA,
  delTipo = null,
}: {
  horas?: number;
  /** El que asigna el tipo de hospital; null sin tipo elegido. */
  delTipo?: number | null;
}) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col">
      {avisos}
      <Lista
        titulo="Esperando cama"
        pie="Un paciente del servicio que espera cama (en urgencias, en recuperación u otro lugar). Si pasa de este tiempo, se resalta y cuenta en tu tablero. El indicador de espera en urgencias usa el umbral oficial del tipo de hospital."
      >
        {[...new Set<number>([...UMBRALES_ESPERA, horas, ...(delTipo ? [delTipo] : [])])]
          .sort((a, b) => a - b)
          .map((h) => (
            <FilaLista
              key={h}
              titulo={`Más de ${h} h`}
              detalle={
                delTipo
                  ? h === delTipo
                    ? "Del tipo de hospital"
                    : undefined
                  : h === UMBRAL_ESPERA_FABRICA
                    ? "De fábrica"
                    : undefined
              }
              seleccionada={horas === h}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() =>
                horas !== h &&
                guardar(
                  () => alertaEsperaCamaAccion(h),
                  () => ({
                    mensaje: `Esperando cama: más de ${h} h.`,
                    deshacer: () => alertaEsperaCamaAccion(horas),
                  }),
                )
              }
            />
          ))}
      </Lista>
    </div>
  );
}

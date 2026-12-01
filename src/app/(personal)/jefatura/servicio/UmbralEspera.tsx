"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { UMBRAL_ESPERA_FABRICA, UMBRALES_ESPERA } from "@/lib/dominio/censo";
import { useCambios } from "../_componentes/useCambios";
import { alertaEsperaCamaAccion } from "./acciones-espera";

/**
 * "Esperando cama": a partir de cuántas horas en Urgencias sin cama se resalta (censo, ficha, Hoy
 * en el piso, entrega y tablero), junto a los demás umbrales de Servicio. Un toque, con aviso y
 * Deshacer.
 */
export function UmbralEspera({ horas = UMBRAL_ESPERA_FABRICA }: { horas?: number }) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col">
      {avisos}
      <Lista
        titulo="Esperando cama"
        pie="Un paciente del servicio sin cama espera en Urgencias. Si pasa de este tiempo, se resalta y cuenta en tu tablero."
      >
        {[...new Set<number>([...UMBRALES_ESPERA, horas])]
          .sort((a, b) => a - b)
          .map((h) => (
            <FilaLista
              key={h}
              titulo={`Más de ${h} h`}
              detalle={h === UMBRAL_ESPERA_FABRICA ? "De fábrica" : undefined}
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

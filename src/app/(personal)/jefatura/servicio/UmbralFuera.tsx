"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { UMBRAL_FUERA_FABRICA, UMBRALES_FUERA } from "@/lib/dominio/censo";
import { useCambios } from "../_componentes/useCambios";
import { alertaFueraAccion } from "./acciones-fuera";

/**
 * "Fuera de la unidad": a partir de cuántas horas fuera se resalta (ficha, Hoy en el piso y el
 * tablero), junto a los demás umbrales de Servicio. Un toque, con aviso y Deshacer.
 */
export function UmbralFuera({ horas = UMBRAL_FUERA_FABRICA }: { horas?: number }) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col">
      {avisos}
      <Lista
        titulo="Fuera de la unidad"
        pie="Un paciente que sale a un estudio o interconsulta en otra unidad conserva su cama. Si pasa de este tiempo sin regresar, se resalta en su ficha, en Hoy en el piso y en tu tablero."
      >
        {[...new Set<number>([...UMBRALES_FUERA, horas])]
          .sort((a, b) => a - b)
          .map((h) => (
            <FilaLista
              key={h}
              titulo={`Más de ${h} h`}
              detalle={h === UMBRAL_FUERA_FABRICA ? "De fábrica" : undefined}
              seleccionada={horas === h}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() =>
                horas !== h &&
                guardar(
                  () => alertaFueraAccion(h),
                  () => ({
                    mensaje: `Fuera de la unidad: más de ${h} h.`,
                    deshacer: () => alertaFueraAccion(horas),
                  }),
                )
              }
            />
          ))}
      </Lista>
    </div>
  );
}

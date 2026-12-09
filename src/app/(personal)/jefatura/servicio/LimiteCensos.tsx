"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { LIMITE_CENSOS_FABRICA_MB, RUTA_CENSOS_ANTERIORES } from "@/lib/dominio/historial-censos";
import { useCambios } from "../_componentes/useCambios";
import { limiteCensosAccion } from "./acciones-limite-censos";

const OPCIONES = [250, 500, 1000, 2000, 5000];

function texto(mb: number): string {
  return mb >= 1000 ? `${(mb / 1000).toLocaleString("es-MX")} GB` : `${mb} MB`;
}

/**
 * «Archivo de censos · límite» (m1, 0691; Ángel, 8 dic: «avisar y seguir guardando»): cuánto
 * puede ocupar el historial de censos del servicio antes de que «Censos anteriores» avise (al 80 %
 * en naranja, al 100 % en rojo). Nunca detiene la copia diaria. Un toque, con aviso y Deshacer.
 */
export function LimiteCensos({ mb = LIMITE_CENSOS_FABRICA_MB }: { mb?: number }) {
  const { guardar, ocupado, avisos } = useCambios();
  return (
    <div className="flex flex-col gap-6" data-limite-censos={mb}>
      {avisos}
      <Lista
        titulo="Archivo de censos · límite"
        pie="Lo que puede ocupar la copia diaria del censo de todos los días. Al 80 % «Censos anteriores» avisa y al 100 % lo dice en rojo, pero la copia de cada día se sigue tomando. Para liberar espacio: exporta y depura los meses viejos."
      >
        {[...new Set([...OPCIONES, mb])]
          .sort((a, b) => a - b)
          .map((n) => (
            <FilaLista
              key={n}
              titulo={texto(n)}
              detalle={n === LIMITE_CENSOS_FABRICA_MB ? "De fábrica" : undefined}
              seleccionada={mb === n}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() =>
                mb !== n &&
                guardar(
                  () => limiteCensosAccion(n),
                  () => ({
                    mensaje: `Archivo de censos: límite de ${texto(n)}.`,
                    deshacer: () => limiteCensosAccion(mb),
                  }),
                )
              }
            />
          ))}
        <FilaLista
          href={RUTA_CENSOS_ANTERIORES}
          icono="calendario"
          colorIcono="turquesa"
          titulo="Ver cuánto ocupa"
          detalle="Censos anteriores"
        />
      </Lista>
    </div>
  );
}

"use client";

import { FilaLista, Lista } from "@/componentes/ui";
import { useCambios } from "../_componentes/useCambios";
import { espacioAdjuntosAccion } from "./acciones-espacio";

/** De fábrica (f1, 0660): 150 archivos y 60 MB por internamiento. */
export const ESPACIO_FABRICA = { archivos: 150, mb: 60 } as const;
const ARCHIVOS = [150, 200, 300, 500];
const MEGAS = [60, 100, 150, 250];

/**
 * «Espacio para estudios y fotos»: cuántos archivos y cuántos MB caben en cada internamiento del
 * servicio. Es lo que el aviso de la ficha («Quedan 9 fotos · Avisa al jefe: puede ampliar el
 * espacio») pide ampliar. Un toque, con aviso y Deshacer.
 */
export function EspacioAdjuntos({
  archivos = ESPACIO_FABRICA.archivos,
  mb = ESPACIO_FABRICA.mb,
}: {
  archivos?: number;
  mb?: number;
}) {
  const { guardar, ocupado, avisos } = useCambios();
  const cambiar = (a: number, m: number, mensaje: string) =>
    guardar(
      () => espacioAdjuntosAccion(a, m),
      () => ({ mensaje, deshacer: () => espacioAdjuntosAccion(archivos, mb) }),
    );
  return (
    <div className="flex flex-col gap-6" data-espacio-servicio="">
      {avisos}
      <Lista
        titulo="Espacio para estudios y fotos · archivos"
        pie="Por internamiento: estudios, documentos y fotos de pendientes. Una curación diaria con foto usa uno al día. La ficha avisa cuando quedan 10 o menos."
      >
        {[...new Set([...ARCHIVOS, archivos])]
          .sort((a, b) => a - b)
          .map((n) => (
            <FilaLista
              key={n}
              titulo={`${n} archivos`}
              detalle={n === ESPACIO_FABRICA.archivos ? "De fábrica" : undefined}
              seleccionada={archivos === n}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() =>
                archivos !== n && cambiar(n, mb, `Espacio: ${n} archivos por internamiento.`)
              }
            />
          ))}
      </Lista>
      <Lista
        titulo="Espacio para estudios y fotos · MB"
        pie="Una foto de pendiente pesa unos 400 KB: 60 MB alcanzan para unas 150. La ficha avisa cuando queda el 10 % o menos."
      >
        {[...new Set([...MEGAS, mb])]
          .sort((a, b) => a - b)
          .map((n) => (
            <FilaLista
              key={n}
              titulo={`${n} MB`}
              detalle={n === ESPACIO_FABRICA.mb ? "De fábrica" : undefined}
              seleccionada={mb === n}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() =>
                mb !== n && cambiar(archivos, n, `Espacio: ${n} MB por internamiento.`)
              }
            />
          ))}
      </Lista>
    </div>
  );
}

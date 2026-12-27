import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { leerCopiasDeDias } from "@/lib/datos/quirofano/copias";
import { rutaDelMesAnterior, type CopiaDeDia } from "@/lib/dominio/quirofano/copias";
import { mayuscula, MESES } from "@/lib/dominio/quirofano/dia";
import { agruparPorAnio } from "@/lib/dominio/historial-censos";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { FallaLectura } from "../../jefatura/_componentes/FallaLectura";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { plural } from "../../_piso/formato";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { DondeEmpiezan } from "./DondeEmpiezan";

const TITULO = "Programaciones anteriores";
export const metadata: Metadata = { title: TITULO };

const VOLVER = { href: RUTA_QUIROFANO, etiqueta: "Mi servicio" };

/**
 * Programaciones anteriores (Ángel, 27-dic; 1572): la copia fija de cada día de Mi servicio, por año y
 * mes. La ve todo el que ve Mi servicio; la RLS solo le da las de su servicio.
 */
export default function PaginaProgramacionesAnteriores() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO} quien={null}>
          <CargandoPiso titulo={TITULO} />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [quien, { cliente }] = await Promise.all([leerQuien(), capturaDeLaPeticion()]);
  let copias: CopiaDeDia[] | null = null;
  try {
    copias = await leerCopiasDeDias(cliente);
  } catch (e) {
    unstable_rethrow(e);
  }
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      <Pantalla
        titulo={TITULO}
        volver={VOLVER}
        subtitulo="Una copia de cada día, guardada sola la noche anterior. No se modifica."
      >
        {!copias ? (
          <FallaLectura que="las programaciones anteriores" className="px-4" />
        ) : copias.length ? (
          <div className="flex flex-col gap-6 pb-8" data-programaciones-anteriores="">
            {agruparPorAnio(copias).map((a) => (
              <Lista
                key={a.anio}
                titulo={String(a.anio)}
                aria-label={`Programaciones de ${a.anio}`}
              >
                {a.meses.map((m) => (
                  <FilaLista
                    key={m.mes}
                    href={rutaDelMesAnterior(m.anio, m.mes)}
                    titulo={mayuscula(MESES[m.mes - 1])}
                    valor={plural(m.copias, "día", "días")}
                    etiqueta={`${mayuscula(MESES[m.mes - 1])} de ${m.anio}: ${plural(m.copias, "día", "días")}`}
                  />
                ))}
              </Lista>
            ))}
            <DondeEmpiezan copias={copias} />
          </div>
        ) : (
          <EstadoVacio
            icono="calendario"
            titulo="Aún no hay copias"
            descripcion="Cada noche, a las 23:59, se guarda sola la programación del día siguiente."
          />
        )}
      </Pantalla>
    </MarcoPiso>
  );
}

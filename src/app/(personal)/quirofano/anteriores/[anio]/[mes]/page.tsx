import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { leerCopiasDeDias } from "@/lib/datos/quirofano/copias";
import {
  mesDeRuta,
  RUTA_ANTERIORES,
  rutaDelDiaAnterior,
  textoCirugias,
  textoGuardadaCorto,
  type CopiaDeDia,
} from "@/lib/dominio/quirofano/copias";
import { diaEnPalabras, mesEnPalabras } from "@/lib/dominio/historial-censos";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { FallaLectura } from "../../../../jefatura/_componentes/FallaLectura";
import { EsperaDeRuta } from "../../../../jefatura/_componentes/MarcoJefatura";
import { capturaDeLaPeticion, leerQuien } from "../../../../_piso/datos";
import { MarcoPiso } from "../../../../_piso/MarcoPiso";
import { DondeEmpiezan } from "../../DondeEmpiezan";

export const metadata: Metadata = { title: "Programaciones anteriores" };

const VOLVER = { href: RUTA_ANTERIORES, etiqueta: "Programaciones anteriores" };

/** Los días guardados de un mes, del más nuevo al más viejo: cuándo se guardó y cuántas cirugías. */
export default function PaginaMesAnterior({
  params,
}: PageProps<"/quirofano/anteriores/[anio]/[mes]">) {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ anio: string; mes: string }> }) {
  const p = await params;
  const elegido = mesDeRuta(p.anio, p.mes);
  if (!elegido) notFound();
  const [quien, { cliente }] = await Promise.all([leerQuien(), capturaDeLaPeticion()]);
  let todas: CopiaDeDia[] | null = null;
  try {
    todas = await leerCopiasDeDias(cliente);
  } catch (e) {
    unstable_rethrow(e);
  }
  const copias = todas?.filter((c) => c.fecha.startsWith(`${p.anio}-${p.mes}-`)) ?? null;
  if (copias?.length === 0) notFound();
  const titulo = mesEnPalabras(elegido.anio, elegido.mes);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      <Pantalla
        titulo={titulo}
        volver={VOLVER}
        subtitulo="Una copia de cada día, guardada sola la noche anterior. No se modifica."
      >
        {copias && todas ? (
          <div className="flex flex-col gap-4 pb-8" data-anteriores-mes={`${p.anio}-${p.mes}`}>
            <Lista aria-label={`Días de ${titulo}`}>
              {copias.map((c) => (
                <FilaLista
                  key={c.id}
                  href={rutaDelDiaAnterior(c.fecha)}
                  titulo={<span data-dia-guardado={c.fecha}>{diaEnPalabras(c.fecha)}</span>}
                  detalle={`${textoGuardadaCorto(c)} · ${textoCirugias(c.cirugias)}`}
                />
              ))}
            </Lista>
            <DondeEmpiezan copias={todas} />
          </div>
        ) : (
          <FallaLectura que="las programaciones anteriores" className="px-4" />
        )}
      </Pantalla>
    </MarcoPiso>
  );
}

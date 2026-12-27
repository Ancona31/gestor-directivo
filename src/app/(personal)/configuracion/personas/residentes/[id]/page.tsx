import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import {
  CargandoPantalla,
  EsperaDeRuta,
  MarcoJefatura,
} from "../../../../jefatura/_componentes/MarcoJefatura";
import { RelojDelServicio } from "../../../../jefatura/_componentes/RelojDelServicio";
import { leerPersonas } from "../../_personas/datos";
import { ListaPersonas } from "../../_personas/ListaPersonas";

const PESTANA = pestanaPersonas("residentes");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * La ficha única de una persona en el teléfono (entrega 2A): su nombre en grande, «‹ Residentes»
 * para volver a la lista y sus secciones. En escritorio, la pestaña con la lista y la ficha lado a
 * lado (ListaPersonas pasa ahí sola).
 */
export default function Pagina({ params }: PageProps<"/configuracion/personas/residentes/[id]">) {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <MarcoJefatura activo={PESTANA.href}>
        <Suspense fallback={<CargandoPantalla titulo={PESTANA.etiqueta} />}>
          <Contenido params={params} />
        </Suspense>
      </MarcoJefatura>
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const lectura = await leerPersonas("residentes");
  const persona = lectura.personas.find((p) => p.id === id);
  if (!persona) notFound();
  return (
    <Pantalla
      titulo={persona.nombre}
      volver={{ href: PESTANA.href, etiqueta: PESTANA.etiqueta }}
      ancho="lectura"
    >
      <RelojDelServicio>
        <ListaPersonas lectura={lectura} seleccion={id} modo="ficha" />
      </RelojDelServicio>
    </Pantalla>
  );
}

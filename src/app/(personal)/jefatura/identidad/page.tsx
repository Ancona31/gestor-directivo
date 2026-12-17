import type { Metadata } from "next";
import { Suspense } from "react";
import { IDENTIDAD_VACIA } from "@/lib/dominio/identidad";
import { leerIdentidad } from "@/lib/servidor/identidad";
import { leerCatalogos } from "@/lib/servidor/formatos";
import { CatalogosFormatos } from "./CatalogosFormatos";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { jefeDeLaPeticion } from "../datos";
import { Identidad } from "./Identidad";

export const metadata: Metadata = { title: "Identidad de la unidad · Jefatura" };

export default function PaginaIdentidad() {
  return (
    <MarcoJefatura activo="/jefatura/identidad">
      <Suspense fallback={<CargandoPantalla titulo="Identidad de la unidad" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [identidad, catalogos] = await Promise.all([
    leerIdentidad(cliente).then((i) => i ?? IDENTIDAD_VACIA),
    leerCatalogos(cliente),
  ]);
  return (
    <Identidad
      identidad={identidad}
      titular={jefe.titular}
      catalogos={
        <CatalogosFormatos
          catalogos={{
            laboratorio: catalogos.laboratorio,
            prequirurgicos: catalogos.prequirurgicos,
            riesgos: catalogos.riesgos,
            beneficios: catalogos.beneficios,
          }}
        />
      }
    />
  );
}

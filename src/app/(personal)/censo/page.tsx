import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { cargarCenso, leerQuien } from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { Censo } from "./Censo";

export const metadata: Metadata = { title: "Censo · Gestor Directivo" };

/**
 * Censo del día: lista agrupada por estado en el teléfono y tabla densa en escritorio (solo la
 * cama queda fija), con búsqueda, filtros y la ficha simplificada del paciente.
 * Las vistas Tarjetas (pase de visita) y Tablero de la maqueta quedan para otro lote.
 */
export default function PaginaCenso({ searchParams }: PageProps<"/censo">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/censo" quien={null} denso>
          <CargandoPiso titulo="Censo" />
        </MarcoPiso>
      }
    >
      <ContenidoCenso searchParams={searchParams} />
    </Suspense>
  );
}

async function ContenidoCenso({ searchParams }: Pick<PageProps<"/censo">, "searchParams">) {
  const [quien, lectura, params] = await Promise.all([leerQuien(), cargarCenso(), searchParams]);
  const paciente = typeof params.paciente === "string" ? params.paciente : null;
  return (
    <MarcoPiso
      activo="/censo"
      quien={quien}
      servicio={lectura.ok ? (lectura.datos.servicio?.nombre ?? null) : null}
      denso
    >
      {lectura.ok ? (
        <Censo censo={lectura.datos} esJefe={quien.esJefe} pacienteInicial={paciente} />
      ) : (
        <Pantalla titulo="Censo">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

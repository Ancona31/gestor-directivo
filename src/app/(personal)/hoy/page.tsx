import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { cargarGuardiaHoy, cargarHoy, leerQuien } from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { HoyEnElPiso } from "./HoyEnElPiso";

export const metadata: Metadata = { title: "Hoy en el piso" };

/**
 * Hoy en el piso: la pantalla de entrada del personal (y visible para el jefe). Vista global del
 * piso y de la guardia de 07:00 a 07:00: prioritarios, cómo va la guardia, pendientes del piso
 * por tipo, preparar para mañana, salidas y ocupación (`app.hoy_en_el_piso()`).
 */
export default function PaginaHoy({ searchParams }: PageProps<"/hoy">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/hoy" quien={null}>
          <CargandoPiso titulo="Hoy en el piso" columnas={3} />
        </MarcoPiso>
      }
    >
      <Hoy searchParams={searchParams} />
    </Suspense>
  );
}

async function Hoy({ searchParams }: Pick<PageProps<"/hoy">, "searchParams">) {
  const [quien, lectura, params, { guardia, ventana }] = await Promise.all([
    leerQuien(),
    cargarHoy(),
    searchParams,
    cargarGuardiaHoy(),
  ]);
  const paciente = typeof params.paciente === "string" ? params.paciente : null;
  return (
    <MarcoPiso
      activo="/hoy"
      quien={quien}
      servicio={lectura.ok ? (lectura.datos.censo.servicio?.nombre ?? null) : null}
    >
      {lectura.ok ? (
        <HoyEnElPiso
          hoy={lectura.datos.hoy}
          censo={lectura.datos.censo}
          esJefe={quien.esJefe}
          miAcceso={quien.miAcceso}
          pacienteInicial={paciente}
          guardia={guardia}
          ventanaEntrega={ventana}
        />
      ) : (
        <Pantalla titulo="Hoy en el piso">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

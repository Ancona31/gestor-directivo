import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { RUTA_MODO_PENDIENTES } from "@/lib/navegacion/bloques";
import {
  capturaDeLaPeticion,
  cargarCenso,
  cargarModo,
  cargarMisAsignados,
  cargarPrioritarios,
  leerQuien,
} from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { leerVersionModo } from "@/lib/datos/pendientera";
import { leerPendientesDeHoy } from "@/lib/datos/pendientes-de-hoy";
import { ModoPendientes } from "./ModoPendientes";
import { PendientesDeHoy } from "./PendientesDeHoy";

export const metadata: Metadata = { title: "Pendientes" };

/**
 * Modo pendientes (Pieza 2 de docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md):
 * solo residentes. Argus propone la tanda que sigue y por qué; una tarea a la vez, con su acción
 * ahí mismo. El médico de base y el jefe no entran (la base tampoco los deja tomar ni aplazar).
 * Lee el censo del día, el estado del modo (`app.modo_estado`, 0491) y los prioritarios del jefe.
 *
 * «Pendientes de hoy» (`?vista=hoy`; 0575, docs/especificacion/origen/pendientes-de-hoy.md) vive en
 * esta misma pantalla: la hoja del jefe con lo pedido hoy, lo hecho palomeado y lo que quedó de
 * ayer. Es lo que ven aquí el médico de base y el jefe; el residente llega desde el modo (y desde el
 * final del pase y Resumen de piso, como todos).
 */
export default function PaginaModoPendientes({ searchParams }: PageProps<"/pendientes">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_MODO_PENDIENTES} quien={null} pantallaCompleta>
          <CargandoPiso titulo="Modo pendientes" />
        </MarcoPiso>
      }
    >
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/pendientes">, "searchParams">) {
  const [params, quien] = await Promise.all([searchParams, leerQuien()]);
  if (quien.tipo !== "residente" || params.vista === "hoy") {
    return <Hoy quien={quien} filtro={typeof params.filtro === "string" ? params.filtro : null} />;
  }
  const [censo, estado, prioritarios, version, asignados] = await Promise.all([
    cargarCenso(),
    cargarModo(),
    cargarPrioritarios(),
    capturaDeLaPeticion()
      .then(({ cliente }) => leerVersionModo(cliente))
      .catch(() => null),
    // Lo asignado a quien mira (0595): la franja «El jefe te asignó…».
    cargarMisAsignados(),
  ]);
  const servicio = censo.ok ? (censo.datos.servicio?.nombre ?? null) : null;
  return (
    <MarcoPiso
      activo={RUTA_MODO_PENDIENTES}
      quien={quien}
      servicio={servicio}
      asignados={asignados}
      enVivo={{}}
      pantallaCompleta
    >
      {censo.ok ? (
        <ModoPendientes
          censo={censo.datos}
          estado={estado}
          prioritarios={prioritarios}
          nombre={quien.nombre}
          version={version}
        />
      ) : (
        <Pantalla titulo="Modo pendientes">
          <ErrorCarga mensaje={censo.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

/**
 * «Pendientes de hoy»: la lectura de 0575 y el censo del día (de él sale la acción de cada renglón
 * abierto, la misma del pase). Si el censo falla, la lista se ve igual, sin botones.
 */
async function Hoy({
  quien,
  filtro,
}: {
  quien: Awaited<ReturnType<typeof leerQuien>>;
  filtro: string | null;
}) {
  const [censo, lectura, asignados] = await Promise.all([
    cargarCenso(),
    capturaDeLaPeticion()
      .then(({ cliente }) => leerPendientesDeHoy(cliente))
      .catch(() => null),
    cargarMisAsignados(),
  ]);
  return (
    <MarcoPiso
      activo={RUTA_MODO_PENDIENTES}
      quien={quien}
      asignados={asignados}
      enVivo={{}}
      servicio={
        lectura?.servicio?.nombre ?? (censo.ok ? (censo.datos.servicio?.nombre ?? null) : null)
      }
    >
      <PendientesDeHoy
        lectura={lectura}
        censo={censo.ok ? censo.datos : null}
        rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
        esJefe={quien.esJefe}
        filtroPedido={filtro}
        conModo={quien.tipo === "residente"}
      />
    </MarcoPiso>
  );
}

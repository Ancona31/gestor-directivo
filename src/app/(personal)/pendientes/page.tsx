import type { Metadata } from "next";
import { Suspense } from "react";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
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
import { AlInstante } from "../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { leerVersionModo } from "@/lib/datos/pendientera";
import { leerPendientesDeHoy, loDelCenso } from "@/lib/datos/pendientes-de-hoy";
import { ModoPendientes } from "./ModoPendientes";
import { PendientesDeHoy } from "./PendientesDeHoy";

export const metadata: Metadata = { title: "Pendientes" };

/**
 * Pendientes (p3): la lista del servicio, la MISMA para el jefe, el médico de base y los residentes
 * (`app.pendientes_del_servicio`, 0976). Solo cambian las acciones por rol.
 *
 * Modo pendientes «uno por uno» (`?vista=modo`; Pieza 2 de
 * docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md): solo residentes. Argus propone la
 * tanda que sigue y por qué; una tarea a la vez, con su acción ahí mismo. Lee el censo del día, el
 * estado del modo (`app.modo_estado`, 0491) y los prioritarios del jefe.
 */
export default function PaginaModoPendientes({ searchParams }: PageProps<"/pendientes">) {
  const cargando = (
    <MarcoPiso activo={RUTA_MODO_PENDIENTES} quien={null}>
      <CargandoPiso titulo="Pendientes" />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo="/pendientes" respaldo={cargando}>
        <Contenido searchParams={searchParams} />
      </AlInstante>
    </Suspense>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/pendientes">, "searchParams">) {
  const [params, quien] = await Promise.all([searchParams, leerQuien()]);
  // p3: la lista es la misma para todos; el residente entra al modo «uno por uno» desde ella.
  if (quien.tipo !== "residente" || params.vista !== "modo") {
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
      enVivo={{ pantalla: "pendientes" }}
      pantallaCompleta
    >
      {censo.ok ? (
        <ProveedorReloj instante={censo.datos.generadoEn} zona={censo.datos.zonaHoraria}>
          <ModoPendientes
            censo={censo.datos}
            estado={estado}
            prioritarios={prioritarios}
            nombre={quien.nombre}
            version={version}
          />
        </ProveedorReloj>
      ) : (
        <Pantalla titulo="Modo pendientes">
          <ErrorCarga mensaje={censo.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

/**
 * La lista: la lectura de 0976 y el censo del día (de él sale la acción de cada renglón
 * abierto, la misma del pase). Si el censo falla, la lista se ve igual, sin botones.
 */
async function Hoy({
  quien,
  filtro,
}: {
  quien: Awaited<ReturnType<typeof leerQuien>>;
  filtro: string | null;
}) {
  // Lo que ya trae el censo de esta misma petición no se lee dos veces: la lista y la tarjeta salen
  // de lo mismo.
  const censoP = cargarCenso();
  const [censo, lectura, asignados] = await Promise.all([
    censoP,
    capturaDeLaPeticion()
      .then(({ cliente }) =>
        leerPendientesDeHoy(
          cliente,
          censoP.then((c) => (c.ok ? loDelCenso(c.datos.pacientes) : null)),
        ),
      )
      .catch(() => null),
    cargarMisAsignados(),
  ]);
  const zona = censo.ok ? censo.datos.zonaHoraria : (lectura?.zona ?? null);
  const lista = (
    <PendientesDeHoy
      lectura={lectura}
      censo={censo.ok ? censo.datos : null}
      rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
      esJefe={quien.esJefe}
      filtroPedido={filtro}
      conModo={quien.tipo === "residente"}
    />
  );
  return (
    <MarcoPiso
      activo={RUTA_MODO_PENDIENTES}
      quien={quien}
      asignados={asignados}
      enVivo={{ pantalla: "pendientes" }}
      servicio={
        lectura?.servicio?.nombre ?? (censo.ok ? (censo.datos.servicio?.nombre ?? null) : null)
      }
    >
      {/* Si no se pudo leer nada, solo se ve el error: no hay días que decir ni que guardar. */}
      {censo.ok || lectura ? (
        <ProveedorReloj
          instante={censo.ok ? censo.datos.generadoEn : ahoraDelServidor().toISOString()}
          zona={zona}
        >
          {lista}
        </ProveedorReloj>
      ) : (
        lista
      )}
    </MarcoPiso>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { listosParaProgramar, programadosPorDia } from "@/lib/dominio/hoy/programacion";
import { capturaDeLaPeticion, cargarGuardiaHoy, cargarHoy, leerQuien } from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { HoyEnElPiso } from "./HoyEnElPiso";

export const metadata: Metadata = { title: "Hoy en el piso" };

/**
 * Hoy en el piso, opción B «Lo urgente primero» (decisiones del 2 dic): la pantalla de entrada del
 * personal (y visible para el jefe). Tarjeta «Ahora», requiere atención, listos para programar, el
 * piso ahora, pendientes por tipo, cómo va la guardia, salidas, preparar para mañana y programados
 * (`app.hoy_en_el_piso()` y el censo del día).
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
  const [quien, lectura, params, { guardia, ventana }, { captura }] = await Promise.all([
    leerQuien(),
    cargarHoy(),
    searchParams,
    cargarGuardiaHoy(),
    capturaDeLaPeticion(),
  ]);
  // Listos para programar (con los días que llevan listos) y programados por día: se arman aquí,
  // en la lectura del servidor, con los renglones del censo que ya recibe todo el personal.
  const ahora = lectura.ok ? lectura.datos.hoy.generado_en : "";
  const listos = lectura.ok ? listosParaProgramar(lectura.datos.censo.pacientes, ahora) : [];
  const programados = lectura.ok
    ? programadosPorDia(lectura.datos.censo.pacientes, ahora)
    : { total: 0, dias: [] };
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
          rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
          miId={captura.tipo === "jefe" ? null : (captura.personalId ?? null)}
          listos={listos}
          programados={programados}
        />
      ) : (
        <Pantalla titulo="Hoy en el piso">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

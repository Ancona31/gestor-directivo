import type { Metadata } from "next";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { Pantalla } from "@/componentes/ui";
import { capturaDeLaPeticion, cargarHoy, cargarMisAsignados, leerQuien } from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { AlInstante } from "../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { HoyAlDia } from "./HoyAlDia";

export const metadata: Metadata = { title: "Resumen de piso" };

/**
 * Resumen de piso (antes «Hoy en el piso»; decisión 30 del 2 dic), como tablero (propuesta A,
 * aprobada el 16 dic): la pantalla de entrada del personal (y visible para el jefe). Arriba, cómo va
 * la guardia y las cifras clave (ocupación, ingresos que entregó la guardia pasada, ingresos de hoy,
 * programados, salidas y pendientes); abajo, requiere atención, quirófano en pestañas (mañana,
 * programados, listos, les falta algo), salidas y pendientes por tipo con los más antiguos
 * (`app.hoy_en_el_piso()`, el censo del día y, aparte, `app.pendientes_antiguos()`).
 */
export default function PaginaHoy({ searchParams }: PageProps<"/hoy">) {
  const cargando = (
    <MarcoPiso activo="/hoy" quien={null}>
      <CargandoPiso titulo="Resumen de piso" columnas={3} />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo="/hoy" respaldo={cargando}>
        <Hoy searchParams={searchParams} />
      </AlInstante>
    </Suspense>
  );
}

async function Hoy({ searchParams }: Pick<PageProps<"/hoy">, "searchParams">) {
  const [quien, lectura, params, { captura }, asignados] = await Promise.all([
    leerQuien(),
    cargarHoy(),
    searchParams,
    capturaDeLaPeticion(),
    // Lo asignado a quien mira (0595): la franja «El jefe te asignó…».
    cargarMisAsignados(),
  ]);
  return (
    <MarcoPiso
      activo="/hoy"
      quien={quien}
      asignados={asignados}
      enVivo={{ pantalla: "hoy" }}
      servicio={lectura.ok ? (lectura.datos.censo.servicio?.nombre ?? null) : null}
    >
      {lectura.ok ? (
        <ProveedorReloj
          instante={lectura.datos.censo.generadoEn}
          zona={lectura.datos.censo.zonaHoraria}
        >
          <HoyAlDia
            {...lectura.datos}
            esJefe={quien.esJefe}
            miAcceso={quien.miAcceso}
            pacienteInicial={typeof params.paciente === "string" ? params.paciente : null}
            rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
            miId={captura.tipo === "jefe" ? null : (captura.personalId ?? null)}
          />
        </ProveedorReloj>
      ) : (
        <Pantalla titulo="Resumen de piso">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

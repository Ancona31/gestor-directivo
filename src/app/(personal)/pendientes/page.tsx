import type { Metadata } from "next";
import { Suspense } from "react";
import { EnlaceTransicion, Pantalla } from "@/componentes/ui";
import { RUTA_MODO_PENDIENTES, RUTA_RESUMEN_PISO } from "@/lib/navegacion/bloques";
import {
  capturaDeLaPeticion,
  cargarCenso,
  cargarModo,
  cargarPrioritarios,
  leerQuien,
} from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { leerVersionModo } from "@/lib/datos/pendientera";
import { ModoPendientes } from "./ModoPendientes";

export const metadata: Metadata = { title: "Modo pendientes" };

/**
 * Modo pendientes (Pieza 2 de docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md):
 * solo residentes. Argus propone la tanda que sigue y por qué; una tarea a la vez, con su acción
 * ahí mismo. El médico de base y el jefe no entran (la base tampoco los deja tomar ni aplazar).
 * Lee el censo del día, el estado del modo (`app.modo_estado`, 0491) y los prioritarios del jefe.
 */
export default function PaginaModoPendientes() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_MODO_PENDIENTES} quien={null} pantallaCompleta>
          <CargandoPiso titulo="Modo pendientes" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [quien, censo, estado, prioritarios, version] = await Promise.all([
    leerQuien(),
    cargarCenso(),
    cargarModo(),
    cargarPrioritarios(),
    capturaDeLaPeticion()
      .then(({ cliente }) => leerVersionModo(cliente))
      .catch(() => null),
  ]);
  const servicio = censo.ok ? (censo.datos.servicio?.nombre ?? null) : null;
  if (quien.tipo !== "residente") {
    return (
      <MarcoPiso activo={RUTA_MODO_PENDIENTES} quien={quien} servicio={servicio}>
        <Pantalla titulo="Modo pendientes">
          <div className="flex flex-col items-start gap-4 pb-8" data-modo-solo-residentes="">
            <p className="text-cuerpo text-texto-secundario">
              El modo pendientes es para los residentes: Argus les reparte el trabajo del piso.
              {quien.tipo === "medico_base"
                ? " Tú asignas lo que pides desde la ficha del paciente."
                : " Lo atorado y los prioritarios están en Resumen de piso."}
            </p>
            <EnlaceTransicion
              href={RUTA_RESUMEN_PISO}
              transicion="volver"
              className="boton-resorte inline-flex min-h-toque items-center rounded-full bg-acento-solido px-5 text-cuerpo font-semibold text-sobre-acento"
            >
              Volver a Resumen de piso
            </EnlaceTransicion>
          </div>
        </Pantalla>
      </MarcoPiso>
    );
  }
  return (
    <MarcoPiso activo={RUTA_MODO_PENDIENTES} quien={quien} servicio={servicio} pantallaCompleta>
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

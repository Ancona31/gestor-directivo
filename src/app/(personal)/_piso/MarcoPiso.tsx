import { Suspense, type ReactNode } from "react";
import { Esqueleto, Pantalla } from "@/componentes/ui";
import { MarcoBloques } from "@/componentes/navegacion/MarcoBloques";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import { ContadorEngrane } from "../jefatura/_componentes/Contadores";
import { cargarPrioritarios, cargarVersionPrioritarios, type Quien } from "./datos";
import { VigiaPrioritarios } from "./Prioritarios";
import { fechaLarga } from "./formato";

/**
 * Marco de las pantallas del bloque Piso (Hoy, Censo, Más): navegación por bloques. Médicos y
 * residentes ven solo Piso (barra lateral en escritorio; Hoy · Censo · Ingresar · Más en el
 * teléfono). El jefe además tiene Inicio, el selector de bloques y el engrane de Configuración.
 */
export function MarcoPiso({
  activo,
  quien,
  servicio = null,
  denso = false,
  pantallaCompleta = false,
  children,
}: {
  activo: string;
  /** null mientras carga (aún no se sabe si es el jefe). */
  quien: Quien | null;
  servicio?: string | null;
  denso?: boolean;
  /** Teléfono sin pestañas (modo pendientes). */
  pantallaCompleta?: boolean;
  children: ReactNode;
}) {
  const esJefe = quien?.esJefe ?? false;
  return (
    <MarcoBloques
      activo={activo}
      persona={quien}
      servicio={servicio}
      fecha={esJefe ? fechaLarga(new Date().toISOString()) : ""}
      contador={esJefe ? <ContadorEngrane /> : null}
      rutaMiAcceso={RUTA_MI_ACCESO}
      denso={denso}
      pantallaCompleta={pantallaCompleta}
    >
      {children}
      {/* Aviso de prioritarios del jefe (hoja con «Enterado») y sondeo ligero de su versión. */}
      {quien ? (
        <Suspense fallback={null}>
          <AvisosDelPiso />
        </Suspense>
      ) : null}
    </MarcoBloques>
  );
}

async function AvisosDelPiso() {
  const [lectura, version] = await Promise.all([cargarPrioritarios(), cargarVersionPrioritarios()]);
  return (
    <VigiaPrioritarios
      version={version}
      avisos={lectura.avisos}
      activos={lectura.activos}
      ahora={lectura.generadoEn || new Date().toISOString()}
    />
  );
}

/** Esqueleto sobrio mientras llegan los datos (bloques con la forma de la pantalla). */
export function CargandoPiso({ titulo, columnas = 1 }: { titulo: string; columnas?: 1 | 3 }) {
  return (
    <Pantalla titulo={titulo} ancho={columnas === 3 ? "amplio" : "lectura"}>
      <div
        aria-busy="true"
        className={columnas === 3 ? "grid gap-6 pb-8 lg:grid-cols-3" : "flex flex-col gap-6 pb-8"}
      >
        <div className="flex flex-col gap-3">
          <Esqueleto forma="linea" etiqueta={`Cargando ${titulo}`} className="w-1/3" />
          <Esqueleto forma="bloque" className="h-16 w-full" etiqueta="" />
          <Esqueleto forma="bloque" className="h-36 w-full" etiqueta="" />
        </div>
        <div className="flex flex-col gap-3">
          <Esqueleto forma="linea" className="w-1/3" etiqueta="" />
          <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="" />
        </div>
        {columnas === 3 ? (
          <div className="flex flex-col gap-3">
            <Esqueleto forma="linea" className="w-1/3" etiqueta="" />
            <Esqueleto forma="bloque" className="h-48 w-full" etiqueta="" />
          </div>
        ) : null}
      </div>
    </Pantalla>
  );
}

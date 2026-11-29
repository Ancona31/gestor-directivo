import type { ReactNode } from "react";
import {
  Avatar,
  EnlaceTransicion,
  Esqueleto,
  Icono,
  Insignia,
  MarcoApp,
  Pantalla,
  type DestinoNavegacion,
} from "@/componentes/ui";
import { iniciales } from "@/lib/dominio/plantilla";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import type { Quien } from "./datos";

export const NOMBRE_APP = "Gestor Directivo";

/**
 * Navegación del piso: Hoy, Censo e Ingresar para todos; Jefatura además para el jefe. En el
 * teléfono, pestañas de vidrio; en escritorio, barra lateral con atajos ⌘1…⌘4.
 */
export function destinosPiso(esJefe: boolean): DestinoNavegacion[] {
  const piso: DestinoNavegacion[] = [
    { href: "/hoy", etiqueta: "Hoy", icono: "cuadricula", seccion: "Piso", color: "azul" },
    { href: "/censo", etiqueta: "Censo", icono: "lista", seccion: "Piso", color: "verde" },
    {
      href: "/censo/ingresar",
      etiqueta: "Ingresar",
      icono: "persona-mas",
      seccion: "Piso",
      color: "indigo",
      transicion: "presentar",
    },
  ];
  return esJefe
    ? [
        ...piso,
        {
          href: "/jefatura",
          etiqueta: "Jefatura",
          icono: "escudo",
          seccion: "Servicio",
          color: "turquesa",
        },
      ]
    : piso;
}

function Pie({ quien, servicio }: { quien: Quien; servicio: string | null }) {
  return (
    <div className="flex flex-col gap-3">
      <Insignia tono="amarillo" intensidad="fuerte" icono="atencion" className="self-start">
        DATOS DE PRUEBA
      </Insignia>
      {quien.miAcceso ? (
        // El bloque de usuario abre "Mi acceso" (PIN, dispositivos, bloquear ahora).
        <EnlaceTransicion
          href={RUTA_MI_ACCESO}
          aria-label={`${quien.nombre}: Mi acceso`}
          className="flex items-center gap-3 rounded-xl px-2 py-2 active:bg-relleno [@media(hover:hover)]:hover:bg-relleno"
        >
          <Usuario quien={quien} servicio={servicio} />
          <Icono nombre="candado" tamano={16} className="shrink-0 text-texto-secundario" />
        </EnlaceTransicion>
      ) : (
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <Usuario quien={quien} servicio={servicio} />
        </div>
      )}
    </div>
  );
}

function Usuario({ quien, servicio }: { quien: Quien; servicio: string | null }) {
  return (
    <>
      <Avatar texto={iniciales(quien.nombre)} semilla={quien.nombre} tamano="chico" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-subencabezado font-semibold text-texto">{quien.nombre}</span>
        <span className="truncate text-pie text-texto-secundario">
          {[quien.rol, servicio].filter(Boolean).join(" · ")}
        </span>
      </div>
    </>
  );
}

/** Marco de las pantallas del piso: ambiente clínico, barra lateral y pestañas. */
export function MarcoPiso({
  activo,
  quien,
  servicio = null,
  denso = false,
  children,
}: {
  activo: string;
  /** null mientras carga (aún no se sabe si es el jefe). */
  quien: Quien | null;
  servicio?: string | null;
  denso?: boolean;
  children: ReactNode;
}) {
  return (
    <MarcoApp
      ambiente="clinico"
      nombre={NOMBRE_APP}
      destinos={destinosPiso(quien?.esJefe ?? false)}
      activo={activo}
      denso={denso}
      pieLateral={quien ? <Pie quien={quien} servicio={servicio} /> : <Esqueleto lineas={2} />}
    >
      {children}
    </MarcoApp>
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

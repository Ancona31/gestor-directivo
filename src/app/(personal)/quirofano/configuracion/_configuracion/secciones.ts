import { RUTA_QUIROFANO_CONFIGURACION } from "@/lib/navegacion/bloques";

/**
 * Secciones de Configuración del quirófano (plan técnico §4.1, Q1P): una ruta por sección, con
 * sus pestañas arriba. «Vigencias» (del servicio) la construye Q2B: aquí solo queda su lugar
 * (`lista: false` se ve atenuada, «pronto», sin llevar a ningún lado; Q2B la enciende).
 */
export type ClaveSeccion = "salas" | "servicios" | "festivos" | "vigencias";

export interface SeccionConfiguracion {
  clave: ClaveSeccion;
  /** Rótulo completo (escritorio). */
  etiqueta: string;
  /** Rótulo corto (teléfono). */
  corta: string;
  href: string;
  lista: boolean;
}

export const SECCIONES_CONFIGURACION: readonly SeccionConfiguracion[] = [
  {
    clave: "salas",
    etiqueta: "Salas y turnos",
    corta: "Salas",
    href: RUTA_QUIROFANO_CONFIGURACION,
    lista: true,
  },
  {
    clave: "servicios",
    etiqueta: "Servicios",
    corta: "Servicios",
    href: `${RUTA_QUIROFANO_CONFIGURACION}/servicios`,
    lista: true,
  },
  {
    clave: "festivos",
    etiqueta: "Festivos",
    corta: "Festivos",
    href: `${RUTA_QUIROFANO_CONFIGURACION}/festivos`,
    lista: true,
  },
  {
    clave: "vigencias",
    etiqueta: "Vigencias",
    corta: "Vigencias",
    href: `${RUTA_QUIROFANO_CONFIGURACION}/vigencias`,
    lista: false,
  },
];

/** La primera vez que se estrena el quirófano se eligen los servicios del hospital. */
export const RUTA_SERVICIOS_PRIMERA_VEZ = `${RUTA_QUIROFANO_CONFIGURACION}/servicios?primera=1`;

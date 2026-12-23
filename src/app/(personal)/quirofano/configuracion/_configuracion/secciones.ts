import { RUTA_QUIROFANO_CONFIGURACION, RUTA_VIGENCIAS_EXTERNA } from "@/lib/navegacion/bloques";

/**
 * Secciones de Configuración del quirófano (plan técnico §4.1, Q1P): una ruta por sección, con
 * sus pestañas arriba. «Colegiada» (Q4A) va primero, como en la especificación (§6.6): el ciclo
 * semanal lo configura el moderador; «Personas» (E4C) es el directorio de la colegiada (un solo
 * panel, lo edita el moderador); los demás jefes lo ven en solo lectura. Una sección con `lista: false` se ve atenuada, «pronto», sin llevar a
 * ningún lado. «Vigencias» es del SERVICIO (Q2B): cualquier jefe o suplente la cambia, sea o no el
 * anfitrión, y el médico de base la ve en solo lectura en la misma ruta.
 */
export type ClaveSeccion =
  "colegiada" | "salas" | "personas" | "servicios" | "festivos" | "vigencias";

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
    clave: "colegiada",
    etiqueta: "Colegiada",
    corta: "Colegiada",
    href: `${RUTA_QUIROFANO_CONFIGURACION}/colegiada`,
    lista: true,
  },
  {
    clave: "salas",
    etiqueta: "Salas y horario",
    corta: "Salas",
    href: RUTA_QUIROFANO_CONFIGURACION,
    lista: true,
  },
  {
    clave: "personas",
    etiqueta: "Personas",
    corta: "Personas",
    href: `${RUTA_QUIROFANO_CONFIGURACION}/personas`,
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
    href: RUTA_VIGENCIAS_EXTERNA,
    lista: true,
  },
];

/** La primera vez que se estrena el quirófano se eligen los servicios del hospital. */
export const RUTA_SERVICIOS_PRIMERA_VEZ = `${RUTA_QUIROFANO_CONFIGURACION}/servicios?primera=1`;

import {
  padreDeRuta,
  RUTA_ATENCION,
  RUTA_CALENDARIO,
  RUTA_CIERRE,
  RUTA_ENTREGAS_ANTERIORES,
  RUTA_INICIO_JEFE,
  RUTA_MAS,
  RUTA_MODO_PENDIENTES,
  RUTA_PASE_VISITA,
  RUTA_PENDIENTES_ANTIGUOS,
  RUTA_QUIROFANO,
  RUTA_QUIROFANO_COLEGIADA,
  RUTA_QUIROFANO_CONFIGURACION,
  RUTA_REPORTES,
  RUTA_RESUMEN_PISO,
  RUTA_SOLICITAR_EXTERNA,
  RUTA_URGENCIA,
  vistaDeRuta,
} from "./bloques";
import { RUTA_CONFIGURACION } from "./configuracion";
import { RUTA_CENSOS_ANTERIORES } from "@/lib/dominio/historial-censos";

/**
 * En qué pantallas están la barra lateral y la de módulos. Las dos se montan una sola vez, en el
 * layout del personal, así que quien decide es la ruta: ni se mueven ni se vuelven a armar al
 * cambiar de pantalla. Reglas puras; una prueba compara esta lista con las páginas que usan el marco.
 */

/** Pantallas con el marco; con `*`, también lo que cuelga de ellas. */
const CON_MARCO = [
  RUTA_INICIO_JEFE,
  RUTA_RESUMEN_PISO,
  RUTA_PASE_VISITA,
  RUTA_PENDIENTES_ANTIGUOS,
  RUTA_ENTREGAS_ANTERIORES,
  "/censo",
  RUTA_MAS,
  RUTA_MODO_PENDIENTES,
  `${RUTA_QUIROFANO}*`,
  RUTA_CALENDARIO,
  RUTA_ATENCION,
  RUTA_REPORTES,
  `${RUTA_CONFIGURACION}*`,
  `${RUTA_CENSOS_ANTERIORES}*`,
  // Las pantallas de antes, con su ruta: sus embudos (alta, ausencia) van a pantalla completa.
  ...[
    "accesos",
    "guardias",
    "identidad",
    "mi-pin",
    "plantilla",
    "residentes",
    "rol",
    "servicio",
    "turnos",
  ].map((r) => `${RUTA_INICIO_JEFE}/${r}`),
];
/** Con jefatura van dentro de la app; sin ella, solas. Lo dice la pantalla al montarse. */
const SEGUN_QUIEN = "/colegiada";

const limpia = (ruta: string) => (ruta.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
const dentro = (r: string, base: string) => r === base || r.startsWith(`${base}/`);

/** ¿La pantalla de esta ruta lleva el marco? «segun»: depende de quién mira. */
export function marcoDeRuta(ruta: string): "si" | "no" | "segun" {
  const r = limpia(ruta);
  if (CON_MARCO.some((x) => (x.endsWith("*") ? dentro(r, x.slice(0, -1)) : r === x))) return "si";
  return dentro(r, SEGUN_QUIEN) ? "segun" : "no";
}

/** La ruta que se marca en las barras: /colegiada, con jefatura, es la Colegiada de Quirófano. */
export function rutaDelMarco(ruta: string): string {
  return dentro(limpia(ruta), SEGUN_QUIEN) ? RUTA_QUIROFANO_COLEGIADA : ruta;
}

/** Sin píldora en el teléfono: van a pantalla completa o llevan su propio «‹ volver». */
const SIN_PILDORA = [
  RUTA_PASE_VISITA,
  RUTA_MODO_PENDIENTES,
  RUTA_SOLICITAR_EXTERNA,
  RUTA_URGENCIA,
  RUTA_CIERRE,
  RUTA_QUIROFANO_CONFIGURACION,
];

/**
 * Quién tiene la píldora de módulos en el teléfono: «todos» (Quirófano y Administrativo: sirve para regresar a Piso),
 * «jefe», o null si ahí va «‹ volver». Nunca las dos cosas: comparten el lugar.
 */
export function pildoraDeRuta(ruta: string): "todos" | "jefe" | null {
  const r = limpia(ruta);
  if (marcoDeRuta(r) !== "si" || SIN_PILDORA.some((x) => dentro(r, x))) return null;
  // La Colegiada es una pestaña de Quirófano: lleva la píldora aunque tenga padre.
  if (padreDeRuta(r) && r !== RUTA_QUIROFANO_COLEGIADA) return null;
  const vista = vistaDeRuta(r);
  return vista.tipo === "bloque" && vista.bloque.clave !== "piso" ? "todos" : "jefe";
}

/** ¿Esta persona ve la píldora aquí? `esJefe` null: todavía no se sabe quién es. */
export function conPildora(lugar: "todos" | "jefe" | null, esJefe: boolean | null): boolean {
  return lugar !== null && (esJefe === true || (lugar === "todos" && esJefe === false));
}

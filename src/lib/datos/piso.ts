/**
 * Lo que Resumen de piso, el pase y el modo pendientes leen además del censo. Lo usan la página y la lectura que
 * hace la pantalla cuando solo cambiaron unos pacientes (`porPaciente` en lecturas-aparte.ts), para que traigan lo
 * mismo. Cada pieza que no se pueda leer va en null, como siempre, y la pantalla dice lo suyo.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerHoyEnElPiso, leerPendientesAntiguos } from "@/lib/datos/censo/lectura";
import { leerSuspendidasDelPiso } from "@/lib/datos/censo/suspendidas";
import { leerGuardiaYVentana } from "@/lib/datos/guardias";
import { leerNovedadesDelPase, leerPaseDeVisita } from "@/lib/datos/pase";
import { leerModo, leerVersionModo } from "@/lib/datos/pendientera";
import { armarAntiguos } from "@/lib/dominio/censo";
import type { EstadoModo } from "@/lib/dominio/pendientera/tipos";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";

const oNulo = () => null;

/** `modo` y `prioritarios`: los de la misma petición, si ya se leyeron. */
export async function leerLoDeHoy(
  cliente: ClienteSupabase,
  prioritariosP: Promise<LecturaPrioritarios>,
  modoP: Promise<EstadoModo | null> = leerModo(cliente).catch(oNulo),
) {
  const [hoy, entrega, antiguos, prioritarios, modo, pase, suspendidas] = await Promise.all([
    leerHoyEnElPiso(cliente),
    leerGuardiaYVentana(cliente).catch(() => ({ guardia: null, ventana: null, estado: null })),
    // «Pendientes más antiguos» (punto 31 del 2 dic; 0370): si falla, su renglón dice «No se pudo leer».
    leerPendientesAntiguos(cliente).then((a) => armarAntiguos(a), oNulo),
    // Prioritarios del jefe (0380): la misma lectura que marca el censo.
    prioritariosP,
    // Modo pendientes (0491): la tarjeta «Ahora» propone lo mismo que el modo al entrar.
    modoP,
    // Pase de visita (0480): «Continuar en la 305» y la línea del jefe. Si falla, no se ven.
    leerPaseDeVisita(cliente).catch(oNulo),
    // Las cirugías suspendidas o canceladas (Quirófano, 0940), con su motivo: siguen a la vista en su día y avisan
    // en «Requiere atención». Si falla, no se ven.
    leerSuspendidasDelPiso(cliente).catch(() => []),
  ]);
  return { hoy, ...entrega, antiguos, prioritarios, modo, pase, suspendidas };
}
export type LoDeHoy = Awaited<ReturnType<typeof leerLoDeHoy>>;

export async function leerLoDelPase(cliente: ClienteSupabase) {
  const [lectura, novedades] = await Promise.all([
    leerPaseDeVisita(cliente).catch(oNulo),
    // Lo nuevo desde el último pase, por cama (1001); si falla, el riel sale sin el número.
    leerNovedadesDelPase(cliente).catch(oNulo),
  ]);
  return { lectura, novedades };
}
export type LoDelPase = Awaited<ReturnType<typeof leerLoDelPase>>;

export async function leerLoDelModo(
  cliente: ClienteSupabase,
  prioritariosP: Promise<LecturaPrioritarios>,
  modo: () => Promise<EstadoModo | null> = () => leerModo(cliente).catch(oNulo),
) {
  // La versión, antes que el estado: lo que cambie en medio sale en el sondeo y se relee de más, nunca se pierde.
  const versionP = leerVersionModo(cliente).catch(oNulo);
  const [estado, prioritarios, version] = await Promise.all([
    versionP.then(modo),
    prioritariosP,
    versionP,
  ]);
  return { estado, prioritarios, version };
}
export type LoDelModo = Awaited<ReturnType<typeof leerLoDelModo>>;

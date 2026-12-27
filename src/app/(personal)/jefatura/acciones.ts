"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type {
  CampoPersona,
  CampoVisto,
  DiasVistos,
  GuardiaVista,
  PeriodoVisto,
  Proteccion,
  Rotacion,
  RotacionVista,
  SuplenciasVistas,
} from "@/lib/dominio/guardado-personas";
import type { DatosDelServicio } from "@/lib/dominio/configuracion";
import type { ActividadSemanal } from "@/lib/dominio/plantilla";
import * as casos from "@/lib/datos/jefatura/operaciones";
import type {
  AjusteGuardado,
  ArranqueVisto,
  ConLoVisto,
  DatosAltaBase,
  DatosAltaResidente,
  DatosAusencia,
  GuardiaCambiada,
  MotivoTurno,
  Resultado,
  ResultadoConChoque,
} from "@/lib/datos/jefatura/operaciones";
import { clienteServidor } from "@/lib/datos/servidor";
import { crearEnlaceDePersona, urlDelEnlace } from "@/lib/servidor/enlaces";

/**
 * Cambios de la jefatura. Cada acción es un envoltorio: arma la sesión del jefe con las cookies,
 * llama al caso de uso de `@/lib/datos/jefatura/operaciones` (validación, base y traducción de
 * errores viven ahí, sin Next) y refresca cuando el caso lo pide. La RLS (app.es_jefe y el
 * servicio de la sesión) es la barrera. Nada se borra: las bajas son lógicas.
 *
 * Aquí solo queda lo que depende de Next: las cookies, `refresh()` y la URL pública de los
 * enlaces (`@/lib/servidor/enlaces` lee las cabeceras de la petición).
 */

export type { CampoPersona } from "@/lib/dominio/guardado-personas";
export type {
  DatosAltaBase,
  DatosAltaResidente,
  DatosAusencia,
  GuardiaCambiada,
  MotivoTurno,
  Resultado,
} from "@/lib/datos/jefatura/operaciones";

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";

/** La sesión del jefe, o ya la respuesta: terminó, o no se pudo comprobar (no es lo mismo). */
async function jefe() {
  const s = await casos.comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  return s ?? mal(SIN_SESION);
}

function mal(error: string): Resultado<never> {
  return { ok: false, error };
}

/** Refresca si el caso de uso lo pide y entrega el resultado tal cual. */
function entregar<R>(r: { resultado: R; refrescar: boolean }): R {
  if (r.refrescar) refresh();
  return r.resultado;
}

// ── Plantilla ────────────────────────────────────────────────────────────────

export async function altaMedicoBase(
  d: DatosAltaBase,
  clave?: string,
): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.altaMedicoBase(s, d, clave));
}

export async function altaResidente(
  d: DatosAltaResidente,
  clave?: string,
): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.altaResidente(s, d, clave));
}

// `guardarDatoDePersona`, `darDeBajaOReactivar`, `guardarAjustesDelServicio` y `darTurnoFueraDeCupo` no se llaman como su caso de uso a propósito: Next saca
// el id de una acción de su nombre. Cuando cambian los argumentos cambia también el nombre, y así una
// pestaña con la versión anterior recibe el aviso de versión nueva.

export async function guardarDatoDePersona(
  id: string,
  campo: CampoPersona,
  valor: string | null,
  lo: ConLoVisto<CampoVisto>,
): Promise<ResultadoConChoque<{ igual: boolean; valor: string | null }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.editarPersona(s, id, campo, valor, lo));
}

export async function darDeBajaOReactivar(
  id: string,
  activo: boolean,
  clave: string,
  lugarPrevio: number | null = null,
  deshace?: number,
): Promise<Resultado<{ igual: boolean; lugarPrevio: number | null; cambio: number }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.cambiarActivo(s, id, activo, clave, lugarPrevio, deshace));
}

export async function cerrarDispositivosDe(personaId: string): Promise<Resultado<number>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.cerrarDispositivosDe(s, personaId));
}

/**
 * Crea (o regenera) el enlace personal de alguien. Regenerar deja fuera los dispositivos del
 * enlace anterior de esa persona y de nadie más. La URL se devuelve una sola vez. Se queda aquí
 * porque `crearEnlaceDePersona` arma la URL con las cabeceras de la petición (Next).
 */
export async function crearEnlacePersona(
  personaId: string,
): Promise<Resultado<{ enlace: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  try {
    const { url } = await crearEnlaceDePersona(s.cliente, personaId);
    refresh();
    return { ok: true, valor: { enlace: url } };
  } catch (e) {
    return mal(casos.mensajeDeEnlacePersona((e as { code?: string }).code));
  }
}

export async function revocarEnlacePersona(personaId: string): Promise<Resultado<number>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.revocarEnlacePersona(s, personaId));
}

export async function revocarDispositivo(sesionId: string): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.revocarDispositivo(s, sesionId));
}

export async function guardarDias(
  personaId: string,
  actividad: ActividadSemanal,
  dias: number[],
  proteccion?: Proteccion<DiasVistos>,
): Promise<Resultado<{ anteriores: number[]; quedaron: number[] }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.guardarDias(s, personaId, actividad, dias, proteccion));
}

export async function registrarAusencia(d: DatosAusencia): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.registrarAusencia(s, d));
}

export async function anularAusencia(id: string): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.anularAusencia(s, id));
}

// ── Rol ──────────────────────────────────────────────────────────────────────

export async function ordenarRol(
  orden: string[],
  lo: ConLoVisto<{ orden: string[] }>,
): Promise<ResultadoConChoque<{ anterior: string[] }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.ordenarRol(s, orden, lo));
}

// ── Configuración del servicio ───────────────────────────────────────────────

export async function guardarAjustesDelServicio(
  nuevo: DatosDelServicio,
  lo: ConLoVisto<DatosDelServicio>,
): Promise<ResultadoConChoque<AjusteGuardado>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.guardarConfiguracion(s, nuevo, lo));
}

// ── Turnos ───────────────────────────────────────────────────────────────────

export async function darTurnoFueraDeCupo(
  nombre: string,
  motivo: MotivoTurno,
  clave: string,
): Promise<Resultado<{ numero: number; fueraDeCupo: boolean }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.turnoFueraDeCupo(s, nombre, motivo, clave));
}

// ── Acceso (0080–0082) ───────────────────────────────────────────────────────

export async function cambiarRotacion(
  personaId: string,
  rotante: boolean,
  fin: string | null,
  proteccion?: Proteccion<RotacionVista>,
): Promise<Resultado<Rotacion & { igual: boolean }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.cambiarRotacion(s, personaId, rotante, fin, proteccion));
}

/** El periodo completo de su rotación, o de planta (1603). */
export async function cambiarPeriodo(
  personaId: string,
  periodo: PeriodoVisto["rotacion"],
  proteccion: Proteccion<Pick<PeriodoVisto, "rotacion">>,
): Promise<Resultado<PeriodoVisto["rotacion"] & { igual: boolean }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.cambiarPeriodo(s, personaId, periodo, proteccion));
}

/** «Reactivar»: vuelve a rotar la misma persona, con otro periodo (1601). */
export async function reactivarRotacion(
  personaId: string,
  alta: { inicio: string; fin: string; guardia: string | null },
  proteccion: Proteccion<PeriodoVisto>,
): Promise<Resultado<{ igual: boolean; anterior: string | null }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.reactivarRotacion(s, personaId, alta, proteccion));
}

export async function deshacerReactivacion(
  anterior: string,
  proteccion: Proteccion<PeriodoVisto>,
): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.deshacerReactivacion(s, anterior, proteccion));
}

// ── Guardias (0172–0174) ─────────────────────────────────────────────────────

export async function iniciarGuardias(
  cuantas: number,
  lo: ConLoVisto<{ guardias: string[] }>,
): Promise<ResultadoConChoque<{ ids: string[] }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.iniciarGuardias(s, cuantas, lo));
}

export async function crearGuardia(
  nombre: string,
  clave: string,
): Promise<ResultadoConChoque<{ id: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.crearGuardia(s, nombre, clave));
}

export async function renombrarGuardia(
  id: string,
  nombre: string,
  lo: ConLoVisto<{ nombre: string }>,
): Promise<ResultadoConChoque> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.renombrarGuardia(s, id, nombre, lo));
}

export async function ponerGuardiaActiva(
  id: string,
  activa: boolean,
  lo: ConLoVisto<{ activa: boolean }>,
  aSuLugar?: boolean,
): Promise<ResultadoConChoque<{ cambio: boolean }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.activarGuardia(s, id, activa, lo, aSuLugar));
}

export async function fijarRotacion(
  desde: string,
  orden: string[],
  lo: ConLoVisto<{ rotacion: ArranqueVisto | null }>,
): Promise<ResultadoConChoque<{ id: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.fijarRotacion(s, desde, orden, lo));
}

export async function ordenarRotacion(
  orden: string[],
  lo: ConLoVisto<{ orden: string[] }>,
): Promise<ResultadoConChoque<{ orden: string[] }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.ordenarRotacion(s, orden, lo));
}

export async function cambiarGuardia(
  residenteId: string,
  guardiaId: string | null,
  proteccion?: Proteccion<GuardiaVista>,
): Promise<Resultado<GuardiaCambiada>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.cambiarGuardia(s, residenteId, guardiaId, proteccion));
}

export async function desbloquearPin(personaId: string): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.desbloquearPin(s, personaId));
}

export async function nombrarSuplente(
  personaId: string,
  desde: string,
  hasta: string,
  proteccion?: Proteccion<SuplenciasVistas>,
): Promise<Resultado<{ id: string; igual: boolean }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.nombrarSuplente(s, personaId, desde, hasta, proteccion));
}

export async function anularSuplencia(id: string): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.anularSuplencia(s, id));
}

/**
 * Enlace de la computadora compartida del piso. El caso de uso devuelve el token; la URL pública
 * se arma aquí (cabeceras de la petición) antes de refrescar, igual que antes.
 */
export async function crearEnlacePiso(): Promise<Resultado<{ enlace: string }>> {
  const s = await jefe();
  if ("ok" in s) return s;
  const r = await casos.crearEnlacePiso(s);
  if (!r.resultado.ok) return entregar({ resultado: r.resultado, refrescar: r.refrescar });
  const enlace = await urlDelEnlace(r.resultado.valor.token);
  return entregar({ resultado: { ok: true, valor: { enlace } }, refrescar: r.refrescar });
}

export async function marcarAvisoJefe(id: string): Promise<Resultado> {
  const s = await jefe();
  if ("ok" in s) return s;
  return entregar(await casos.marcarAvisoJefe(s, id));
}

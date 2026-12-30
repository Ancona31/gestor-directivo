import { cache } from "react";
import type { SolicitudBandeja } from "@/lib/acceso/registro";
import { exigirJefe } from "@/lib/datos/exigir-sesion";
import * as lecturas from "@/lib/datos/jefatura/lecturas";
import type {
  AvisoJefatura,
  AvisosAcceso,
  Dispositivo,
  Guardias,
  LugarRol,
  TurnoDelDia,
  VersionConfig,
} from "@/lib/datos/jefatura/lecturas";
import { miFoto } from "@/lib/servidor/fotos-perfil";

/**
 * Lecturas de las pantallas de la jefatura, siempre con la sesión del jefe (la RLS de su
 * servicio decide qué ve). Una sola lectura de la cuenta por petición. Las consultas viven en
 * src/lib/datos/jefatura/lecturas.ts (sin Next); aquí solo se pone la sesión de la petición y el
 * `cache()` de React.
 */
export const jefeDeLaPeticion = cache(exigirJefe);

export type {
  AusenciaFicha,
  AvisoAcceso,
  AvisoJefatura,
  AvisosAcceso,
  DiaDeGuardia,
  Dispositivo,
  GuardiaCatalogo,
  GuardiaDePersona,
  Guardias,
  LugarRol,
  PersonaEnGuardia,
  PersonaFicha,
  PinBloqueado,
  TurnoDelDia,
  VersionConfig,
} from "@/lib/datos/jefatura/lecturas";
export { RUTA_DISPOSITIVOS } from "@/lib/datos/jefatura/lecturas";

/**
 * Plantilla completa del servicio (activos e inactivos) con sus datos propios, guardia, días,
 * ausencias y dispositivos. Una lectura por petición: la usan las dos plantillas, Guardias,
 * Accesos y el resumen de Configuración.
 */
export const leerPlantilla = cache(async (): ReturnType<typeof lecturas.leerPlantilla> => {
  const { cliente, jefe } = await jefeDeLaPeticion();
  return lecturas.leerPlantilla(cliente, jefe.zonaHoraria);
});

/** Catálogo, rotación y calendario de `dias` días desde hoy (app.calendario_guardias). */
export async function leerGuardias(dias = 28): Promise<Guardias> {
  const { cliente, jefe } = await jefeDeLaPeticion();
  return lecturas.leerGuardias(cliente, jefe.zonaHoraria, dias);
}

/** Médicos de base activos con su lugar en el rol (app.rol_del_servicio). */
export async function leerRol(): Promise<LugarRol[]> {
  const { cliente } = await jefeDeLaPeticion();
  return lecturas.leerRol(cliente);
}

/** Configuración vigente del servicio del jefe. */
export async function leerConfiguracion() {
  return lecturas.leerConfiguracion(await jefeDeLaPeticion());
}

/** Últimas versiones de la configuración y qué cambió en cada una (contra la anterior). */
export async function leerVersiones(
  nombresUmbral: Record<string, string>,
  limite = 12,
): Promise<VersionConfig[]> {
  return lecturas.leerVersiones(await jefeDeLaPeticion(), nombresUmbral, limite);
}

/** Dispositivos con sesión vigente en el servicio. */
export async function leerDispositivos(): Promise<Dispositivo[]> {
  const { cliente } = await jefeDeLaPeticion();
  return lecturas.leerDispositivos(cliente);
}

/** Turnos de atención de hoy, en la zona de la unidad. */
export async function leerTurnosDeHoy(): Promise<TurnoDelDia[]> {
  return lecturas.leerTurnosDeHoy(await jefeDeLaPeticion());
}

/** Ocupación de camas del servicio (app.ocupacion_servicio). */
export async function leerOcupacion() {
  return lecturas.leerOcupacion(await jefeDeLaPeticion());
}

/** La foto de perfil del jefe o del suplente (0809) para la barra lateral; null sin foto. */
export async function leerMiFotoDeJefe(): Promise<string | null> {
  const { cliente } = await jefeDeLaPeticion();
  return (await miFoto(cliente).catch(() => null))?.url ?? null;
}

/** La matrícula del jefe o del suplente que está en su cuenta (undefined: aquí no se puede leer). */
export async function leerMiMatricula() {
  return lecturas.leerMiMatricula(await jefeDeLaPeticion());
}

/** Nombre del servicio del jefe. */
export async function leerServicio() {
  return lecturas.leerServicio(await jefeDeLaPeticion());
}

/** Avisos automáticos al jefe sin leer (dispositivo nuevo, ráfaga, alta, PIN, rotante; 0080–0083). */
export async function leerAvisos(): Promise<AvisoJefatura[]> {
  const { cliente } = await jefeDeLaPeticion();
  return lecturas.leerAvisos(cliente);
}

// ── Avisos de acceso (tablero, engrane y Configuración) ──────────────────────

/**
 * La bandeja del registro con enlace (app.solicitudes_de_mi_servicio, 1004): pendientes y no
 * autorizadas de los últimos 30 días del servicio de la sesión. Una lectura por petición.
 */
export const leerSolicitudesDeAcceso = cache(async (): Promise<SolicitudBandeja[]> => {
  const { cliente } = await jefeDeLaPeticion();
  return lecturas.leerSolicitudesDeAcceso(cliente);
});

/**
 * Avisos sin leer más los PIN bloqueados en este momento (app.pines_bloqueados). Una lectura por
 * petición: la usan el tablero, el contador del engrane y Configuración. La bandeja sale de
 * `leerSolicitudesDeAcceso` (la misma lectura de la petición).
 */
export const leerAvisosAcceso = cache(async (): Promise<AvisosAcceso> => {
  const { cliente } = await jefeDeLaPeticion();
  return lecturas.leerAvisosAcceso(cliente, () => leerSolicitudesDeAcceso());
});

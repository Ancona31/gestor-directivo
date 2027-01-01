import { cache } from "react";
import { leerModo } from "@/lib/datos/pendientera";
import type { EstadoModo } from "@/lib/dominio/pendientera/tipos";
import type { EgresosDeHoy, HoyEnElPisoCrudo } from "@/lib/dominio/censo";
import {
  ErrorCenso,
  leerCensoDelDia,
  leerEgresosDeHoy,
  leerHoyEnElPiso,
  leerPrioritarios,
  leerVersionPrioritarios,
  type CensoDelDia,
} from "@/lib/datos/censo";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { leerHuellaDeLaPantalla } from "@/lib/datos/en-vivo";
import { leerMiVista, MI_VISTA_SIN_GUARDAR, type MiVistaCenso } from "@/lib/datos/censo/vista";
import {
  ESTILO_IMPRESO_SIN_GUARDAR,
  leerEstiloImpreso,
  type EstiloImpresoGuardado,
} from "@/lib/datos/censo/estilo-impreso";
import { leerGuardiaYVentana, type EstadoEntrega, type GuardiaEn } from "@/lib/datos/guardias";
import type { VentanaEntrega } from "@/lib/dominio/entrega";
import { detalleResidente } from "@/lib/dominio/guardias";
import { leerMisAsignados } from "@/lib/datos/asignados";
import { miFoto } from "@/lib/servidor/fotos-perfil";
import type { AsignadoAMi } from "@/lib/dominio/asignados";

/**
 * Lecturas de las pantallas del piso (Hoy en el piso, Censo) con la sesión de quien mira: la RLS
 * de su servicio decide qué ve. Una sola comprobación de sesión por petición.
 *
 * Y la huella del «en vivo» con que se pinta la pantalla (q2), leída AQUÍ, antes de soltar el
 * cliente: toda lectura de la pantalla espera a `capturaDeLaPeticion`, así que la huella siempre
 * es de antes que los datos. Un cambio que entre en medio queda en los datos y mueve la huella (a
 * lo más, una lectura de más al conectar); nunca al revés (un cambio fuera de los datos con la
 * huella ya movida), que sería un cambio perdido. `MarcoPiso` la entrega al en vivo de la pantalla.
 */
export const capturaDeLaPeticion = cache(async () => {
  const c = await exigirCaptura();
  return { ...c, huellaEnVivo: await leerHuellaDeLaPantalla(c.cliente) };
});

export interface Quien {
  /** Id interno (personal): con él la barra recuerda qué módulos dejó cerrados en este aparato. */
  id: string;
  nombre: string;
  /** "Jefe de servicio", "Residente R2", "Médico de base". */
  rol: string;
  esJefe: boolean;
  /** Tipo de personal de quien mira (la entrega la cierran los residentes, 0185). */
  tipo?: "jefe" | "medico_base" | "residente" | null;
  /** Teléfono o computadora propia (enlace personal): tiene "Mi acceso" (PIN y dispositivos). */
  miAcceso: boolean;
  /** La computadora del piso: lleva «Terminar» en la barra lateral. */
  compartida?: boolean;
  /** Su foto de perfil (URL firmada de vida corta, 0809), para la barra lateral; null sin foto. */
  foto?: string | null;
}

const ROL: Record<string, string> = {
  jefe: "Jefe de servicio",
  medico_base: "Médico de base",
  residente: "Residente",
};

/** Nombre y rol de quien captura (para el pie de la barra lateral). */
export const leerQuien = cache(async (): Promise<Quien> => {
  const { cliente, captura } = await capturaDeLaPeticion();
  // La foto propia (0809) en la misma vuelta; si no se puede leer, iniciales.
  const foto = miFoto(cliente)
    .then((f) => f?.url ?? null)
    .catch(() => null);
  if (captura.tipo === "jefe") {
    return {
      id: captura.jefe.id,
      nombre: captura.jefe.nombre,
      rol: ROL.jefe,
      esJefe: true,
      tipo: "jefe",
      miAcceso: false,
      foto: await foto,
    };
  }
  const [{ data }, url] = await Promise.all([
    cliente
      .from("personal_lista")
      .select("nombre_completo, tipo, grado, guardia")
      .eq("id", captura.personalId!)
      .maybeSingle(),
    foto,
  ]);
  return {
    id: captura.personalId!,
    foto: url,
    nombre: data?.nombre_completo ?? "Personal del servicio",
    rol: data
      ? data.tipo === "residente"
        ? [ROL.residente, detalleResidente(data.grado, data.guardia)].filter(Boolean).join(" · ")
        : (ROL[data.tipo ?? ""] ?? "")
      : "",
    esJefe: false,
    tipo:
      data?.tipo === "residente" || data?.tipo === "medico_base" || data?.tipo === "jefe"
        ? data.tipo
        : null,
    miAcceso: captura.tipo === "dispositivo" && captura.sesion.nombre_fijo,
    compartida: captura.tipo === "dispositivo" && captura.sesion.compartida,
  };
});

export type Lectura<T> = { ok: true; datos: T } | { ok: false; error: string };

function mensaje(e: unknown): string {
  if (e instanceof ErrorCenso) {
    return e.codigo === "sin_permiso"
      ? "Tu sesión ya no tiene permiso para ver el censo. Vuelve a entrar con tu enlace."
      : e.message;
  }
  return "No se pudo cargar. Revisa la conexión y vuelve a intentarlo.";
}

/**
 * Prioritarios del jefe activos (0380), una vez por petición: los usan la franja de Resumen de
 * piso, las marcas del censo y la ficha, la entrega y el aviso del marco. Si falla, vacío.
 */
export const cargarPrioritarios = cache(async (): Promise<LecturaPrioritarios> => {
  const { cliente } = await capturaDeLaPeticion();
  return leerPrioritarios(cliente);
});

/** Versión de los prioritarios para el sondeo del aviso (null si no se pudo leer). */
export const cargarVersionPrioritarios = cache(async (): Promise<string | null> => {
  const { cliente } = await capturaDeLaPeticion();
  return leerVersionPrioritarios(cliente).catch(() => null);
});

/**
 * Lo asignado a quien mira (0595), una vez por petición: la franja «El jefe te asignó…», las marcas
 * «para ti» del censo y del pase y el punto de partida del aviso de lo nuevo. Solo los residentes
 * reciben asignaciones: a los demás no se les pregunta. Si falla, null (la pantalla se ve igual y
 * el aviso lo vuelve a intentar).
 */
export const cargarMisAsignados = cache(async (): Promise<AsignadoAMi[] | null> => {
  const quien = await leerQuien();
  if (quien.tipo !== "residente") return [];
  const { cliente } = await capturaDeLaPeticion();
  return leerMisAsignados(cliente).catch(() => null);
});

/**
 * Lo que la base sabe del modo pendientes (0491): tomas, aplazamientos, quién está en el modo y
 * cuántos hechos lleva quien mira. Si falla, vacío (Resumen de piso se ve igual; el modo avisa).
 */
export const cargarModo = cache(async (): Promise<EstadoModo | null> => {
  const { cliente } = await capturaDeLaPeticion();
  return leerModo(cliente).catch(() => null);
});

/** Censo del día completo (filas con todo lo que deduce el dominio). */
export async function cargarCenso(): Promise<Lectura<CensoDelDia>> {
  const { cliente } = await capturaDeLaPeticion();
  try {
    return {
      ok: true,
      datos: await leerCensoDelDia(cliente, new Date(), { prioritarios: cargarPrioritarios() }),
    };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

/**
 * «Egresos de hoy» del censo (0221). null si no se pudo leer: el censo se ve igual y la lista dice
 * «No se pudo leer» con «Reintentar».
 */
export async function cargarEgresosDeHoy(): Promise<EgresosDeHoy | null> {
  const { cliente } = await capturaDeLaPeticion();
  return leerEgresosDeHoy(cliente).catch(() => null);
}

/**
 * «Mi vista» del censo y la última pestaña de quien mira (0290). Si no se puede leer, el censo
 * abre en la oficial y «Mi vista» arranca como copia de ella (sin guardarse).
 */
export async function cargarMiVistaCenso(): Promise<MiVistaCenso> {
  const { cliente } = await capturaDeLaPeticion();
  return leerMiVista(cliente).catch(() => MI_VISTA_SIN_GUARDAR);
}

/** Estilo del censo impreso: el de la jefatura y la última elección de quien mira (0360). */
export async function cargarEstiloImpreso(): Promise<EstiloImpresoGuardado> {
  const { cliente } = await capturaDeLaPeticion();
  return leerEstiloImpreso(cliente).catch(() => ESTILO_IMPRESO_SIN_GUARDAR);
}

/**
 * Guardia de hoy según el rol de guardias (null si no hay rotación o falla: no se muestra) y la
 * ventana del acceso a la entrega (de las 05:00 a la hora de corte; null si no se pudo leer).
 */
export async function cargarGuardiaHoy(): Promise<{
  guardia: GuardiaEn | null;
  ventana: VentanaEntrega | null;
  /** La entrega del relevo de ahora, también sin rotación (0581: el jefe la cierra a mano). */
  estado?: EstadoEntrega | null;
}> {
  const { cliente } = await capturaDeLaPeticion();
  return leerGuardiaYVentana(cliente).catch(() => ({ guardia: null, ventana: null, estado: null }));
}

/** Hoy en el piso más el censo (la ficha se abre desde cualquier lista). */
export async function cargarHoy(): Promise<Lectura<{ hoy: HoyEnElPisoCrudo; censo: CensoDelDia }>> {
  const { cliente } = await capturaDeLaPeticion();
  try {
    const [hoy, censo] = await Promise.all([
      leerHoyEnElPiso(cliente),
      leerCensoDelDia(cliente, new Date(), { prioritarios: cargarPrioritarios() }),
    ]);
    return { ok: true, datos: { hoy, censo } };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

import type { FaltaDeAcceso } from "@/lib/acceso/configuracion-acceso";
import { entornoPublicoSupabase } from "@/lib/datos/entorno";
import { clientePrivilegiado } from "./cliente";
import { problemaDePimienta, type ProblemaPimienta } from "./pimienta";

/**
 * Salud del arranque del acceso (auditoría de arranque, «salud»; docs/operacion/primer-arranque.md
 * y docs/especificacion/acceso.md §11): lo que tiene que estar fuera de la app para que alguien
 * pueda entrar, comprobado al desplegar (/api/salud y `npm run humo`) y a la vista de la jefatura.
 *
 *  - ACCESO_PIMIENTA puesta y bien formada (y, si está, ACCESO_PIMIENTA_ANTERIOR).
 *  - Inicios anónimos encendidos en Supabase Auth: cada entrada con nombre y PIN, código o huella
 *    abre una sesión anónima (privilegiado/entrada.ts::canjear). Se pregunta a /auth/v1/settings con
 *    la clave publicable: no crea ningún usuario ni deja basura.
 *  - Ninguna unidad sin dirección del hospital y la tarea diaria (pg_cron: mantener_accesos)
 *    programada: app.salud_acceso() (0826), en agregado y sin nombres.
 *
 * Nunca devuelve secretos ni datos de personas: solo los nombres de lo que falta.
 */

export type EstadoSalud = "ok" | "fallo" | "sin_configurar";

const FALTA_DE_PIMIENTA: Record<ProblemaPimienta, FaltaDeAcceso> = {
  falta: "pimienta_falta",
  mal_formada: "pimienta_mal_formada",
  anterior_mal_formada: "pimienta_anterior_mal_formada",
  misma_version: "pimienta_misma_version",
};

/** Lo que falta de la pimienta, o null. */
export function faltaDePimienta(): FaltaDeAcceso | null {
  const p = problemaDePimienta();
  return p ? FALTA_DE_PIMIENTA[p] : null;
}

function conTiempo(init: RequestInit | undefined, ms: number): RequestInit {
  return { ...init, signal: AbortSignal.timeout(ms) };
}

/**
 * ¿Supabase Auth deja crear sesiones anónimas? true / false; null si no se pudo saber (red).
 * GoTrue publica su configuración en /auth/v1/settings (external.anonymous_users).
 */
export async function anonimosEncendidos(): Promise<boolean | null> {
  try {
    const { url, clavePublica } = entornoPublicoSupabase();
    const r = await fetch(
      `${url.replace(/\/+$/, "")}/auth/v1/settings`,
      conTiempo({ headers: { apikey: clavePublica }, cache: "no-store" }, 4000),
    );
    if (!r.ok) return null;
    const cuerpo = (await r.json()) as { external?: { anonymous_users?: unknown } };
    return cuerpo.external?.anonymous_users === true;
  } catch {
    return null;
  }
}

/**
 * ¿Una respuesta de Supabase COMPRUEBA una falta? Solo un 4xx (clave equivocada, esquema sin
 * exponer, permiso roto, función que no existe). Sin respuesta (status 0: red, tiempo agotado) o un
 * 5xx (Supabase caído o lento) no se pudo comprobar nada: advertencia, no falla (tercera auditoría).
 */
export function esFaltaComprobada(status: number | undefined): boolean {
  return typeof status === "number" && status >= 400 && status < 500;
}

export type AdvertenciaSalud = "anonimos_desconocido" | "base_desconocida";

export interface SaludAcceso {
  estado: EstadoSalud;
  /** Lo que falta, comprobado (nunca secretos). «base»: la base respondió que no (4xx). */
  faltan: (FaltaDeAcceso | "base")[];
  /** Lo que no se pudo comprobar (red, tiempo agotado, Supabase caído): advierte, no falla. */
  advertencias: AdvertenciaSalud[];
}

/** Todo junto, para /api/salud y la prueba de humo. */
export async function saludAcceso(): Promise<SaludAcceso> {
  try {
    entornoPublicoSupabase();
  } catch {
    return { estado: "sin_configurar", faltan: [], advertencias: [] };
  }
  const faltan: SaludAcceso["faltan"] = [];
  const advertencias: SaludAcceso["advertencias"] = [];
  const pimienta = faltaDePimienta();
  if (pimienta) faltan.push(pimienta);
  const [anonimos, base] = await Promise.all([
    anonimosEncendidos(),
    (async () => {
      try {
        const { data, error, status } = await clientePrivilegiado()
          .schema("app")
          .rpc("salud_acceso")
          .abortSignal(AbortSignal.timeout(4000));
        if (!error && data?.[0]) return { fila: data[0] };
        return { fila: null, comprobada: esFaltaComprobada(status) };
      } catch {
        return { fila: null, comprobada: false };
      }
    })(),
  ]);
  if (anonimos === false) faltan.push("anonimos_apagados");
  else if (anonimos === null) advertencias.push("anonimos_desconocido");
  if (base.fila) {
    if (base.fila.unidades_sin_direccion > 0) faltan.push("sin_direccion");
    if (!base.fila.tarea_programada) faltan.push("tarea_sin_programar");
  } else if (base.comprobada) faltan.push("base");
  else advertencias.push("base_desconocida");
  return { estado: faltan.length ? "fallo" : "ok", faltan, advertencias };
}

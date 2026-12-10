"use server";

import type { TipoCodigo } from "@/lib/acceso/codigos";
import { problemaPinNuevo } from "@/lib/acceso/pin";
import type { MiEquipo } from "@/lib/acceso/mis-equipos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import {
  buscarPersonas,
  entrarConCodigo,
  entrarConPin,
  revisarCodigo,
  tomarCodigoDelQr,
  type Canje,
  type Coincidencia,
  type ResultadoCodigo,
  type ResultadoEntrada,
} from "@/lib/servidor/privilegiado/entrada";
import { prehashPropio } from "@/lib/servidor/privilegiado/pimienta";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Acciones de /entrada (equipo nuevo, sin sesión todavía): búsqueda de nombre, nombre + PIN y
 * códigos de un solo uso. Todo lo que necesita la clave de servicio está en
 * `privilegiado/entrada.ts`, que primero comprueba el hospital que este equipo recuerda. Aquí solo
 * se traducen los resultados a lo que la pantalla muestra: las respuestas son parejas (nadie
 * averigua quién existe ni quién tiene PIN) y el boleto nunca llega al navegador.
 */

/** Uno de sus otros equipos, como lo nombra la maqueta («iPhone», «Desde el 2 dic · usado ayer»). */
export type EquipoPropio = Pick<MiEquipo, "id" | "nombre" | "detalle" | "tipo">;

/** Después de entrar: si quedó recordado, sus otros equipos y su tope (para «Ya tienes 2 equipos»). */
export interface Adentro {
  recordado: boolean;
  otros: EquipoPropio[];
  /** Equipos recordados que admite su servicio (`dispositivos_por_persona`). */
  maximo: number;
}

export type RespuestaEntrada =
  | ({ resultado: "ok" } & Adentro)
  | { resultado: "incorrecto" | "apagado" | "terminado" | "error"; mensaje: string | null }
  | { resultado: "pausado" | "tope_hospital" | "demasiados"; minutos: number };

/** Minutos que faltan, redondeados hacia arriba (nunca «0 min» mientras siga en pausa). */
function minutosHasta(hasta: string | null, porOmision: number): number {
  if (!hasta) return porOmision;
  return Math.max(1, Math.ceil((Date.parse(hasta) - Date.now()) / 60_000));
}

/** Sus otros equipos y su tope (lo que sigue a «Entrar» si ya tenía todos los recordados). */
async function otrosEquipos(cliente: ClienteSupabase): Promise<Pick<Adentro, "otros" | "maximo">> {
  const { equipos, maximo } = await leerMisEquipos(cliente);
  return {
    otros: equipos
      .filter((d) => !d.esEste)
      .map(({ id, nombre, detalle, tipo }) => ({ id, nombre, detalle, tipo })),
    maximo,
  };
}

async function adentro(canje: Canje): Promise<Adentro> {
  return { recordado: canje.sesion.recordado, ...(await otrosEquipos(canje.cliente)) };
}

const SIN_HOSPITAL = "Abre la dirección de tu hospital (la del QR de tu servicio) para entrar.";

// ── Nombre ───────────────────────────────────────────────────────────────────

export async function buscarNombres(
  texto: string,
): Promise<{ ok: true; personas: Coincidencia[] } | { ok: false; error: string }> {
  const r = await buscarPersonas(texto).catch(() => ({
    ok: false as const,
    motivo: "error" as const,
  }));
  if (r.ok) return r;
  return {
    ok: false,
    error:
      r.motivo === "demasiadas"
        ? "Demasiadas búsquedas. Espera unos minutos."
        : r.motivo === "sin_hospital"
          ? SIN_HOSPITAL
          : "No se pudo buscar. Vuelve a intentarlo.",
  };
}

// ── Nombre + PIN ─────────────────────────────────────────────────────────────

export async function entrarConNombre(ref: string, pin: string): Promise<RespuestaEntrada> {
  let r: Awaited<ReturnType<typeof entrarConPin>>;
  try {
    r = await entrarConPin(ref, pin);
  } catch {
    return { resultado: "error", mensaje: "No se pudo comprobar. Vuelve a intentarlo." };
  }
  return traducir(r.resultado, r.pausadoHasta, r.canje);
}

async function traducir(
  resultado: ResultadoEntrada,
  pausadoHasta: string | null,
  canje: Canje | null,
): Promise<RespuestaEntrada> {
  switch (resultado) {
    case "ok":
      return canje
        ? { resultado: "ok", ...(await adentro(canje)) }
        : { resultado: "error", mensaje: "No se pudo entrar. Vuelve a intentarlo." };
    case "incorrecto":
      return { resultado: "incorrecto", mensaje: "Nombre o PIN incorrectos." };
    case "pausado":
      return { resultado: "pausado", minutos: minutosHasta(pausadoHasta, 10) };
    case "tope_hospital":
      return { resultado: "tope_hospital", minutos: minutosHasta(pausadoHasta, 15) };
    case "demasiados":
      return { resultado: "demasiados", minutos: 10 };
    case "apagado":
      return { resultado: "apagado", mensaje: null };
    case "terminado":
      return { resultado: "terminado", mensaje: null };
    case "sin_hospital":
      return { resultado: "error", mensaje: SIN_HOSPITAL };
  }
}

// ── Ya tienes 2 equipos ──────────────────────────────────────────────────────

/** Cierra uno de sus otros equipos y recuerda este (app.fn_recordar_este_equipo). */
export async function cerrarOtroYRecordar(sesionId: string): Promise<Adentro> {
  const cliente = await clienteServidor();
  await cliente.schema("app").rpc("fn_cerrar_mi_equipo", { p_sesion: sesionId });
  const { data } = await cliente.schema("app").rpc("fn_recordar_este_equipo");
  return { recordado: data === true, ...(await otrosEquipos(cliente)) };
}

// ── Códigos ──────────────────────────────────────────────────────────────────

export interface RespuestaCodigo {
  resultado: ResultadoCodigo | "error";
  nombre: string | null;
  tipo: TipoCodigo | null;
}

const CODIGO_NO_SIRVE =
  "Ese código no sirve. Puede estar mal escrito, ya usado o vencido. Pide otro.";

/** Mensaje de un código que no sirve (alta: «vencido» y «usado» tienen pantalla propia). */
function mensajeCodigo(r: ResultadoCodigo | "error"): string | null {
  if (r === "ok" || r === "vencido" || r === "usado") return null;
  if (r === "demasiados") return "Demasiados intentos. Espera unos minutos.";
  if (r === "sin_hospital") return SIN_HOSPITAL;
  if (r === "error") return "No se pudo revisar. Vuelve a intentarlo.";
  return CODIGO_NO_SIRVE;
}

/** «Hola, [nombre]»: revisa el código sin gastarlo. `tipo` nulo: el de la hoja o el de PIN. */
export async function revisarCodigoEscrito(
  texto: string,
  tipo: TipoCodigo | null,
): Promise<RespuestaCodigo & { mensaje: string | null }> {
  const r = await revisarCodigo(texto, tipo).catch(() => null);
  if (!r) return { resultado: "error", nombre: null, tipo: null, mensaje: mensajeCodigo("error") };
  // El de PIN no tiene «vencido» ni «usado»: misma respuesta que uno que no existe.
  const resultado =
    r.tipo === "pin" && (r.resultado === "vencido" || r.resultado === "usado")
      ? "no_valido"
      : r.resultado;
  return { resultado, nombre: r.nombre, tipo: r.tipo, mensaje: mensajeCodigo(resultado) };
}

export type RespuestaEntradaCodigo =
  | ({ resultado: "ok"; tipo: TipoCodigo; pinGuardado: boolean } & Adentro)
  | { resultado: Exclude<ResultadoCodigo, "ok"> | "error"; mensaje: string | null };

/**
 * «Sí, soy yo» (código de la hoja) o el PIN nuevo ya escrito dos veces (código de PIN): gasta el
 * código, crea la sesión de este navegador y, con el de PIN, guarda el PIN nuevo en esa misma
 * sesión. Sin PIN nuevo, el proxy lleva a /bienvenida a crearlo.
 */
export async function entrarConCodigoEscrito(
  texto: string,
  tipo: TipoCodigo,
  pinNuevo?: string,
): Promise<RespuestaEntradaCodigo> {
  if (pinNuevo !== undefined && problemaPinNuevo(pinNuevo))
    return { resultado: "error", mensaje: problemaPinNuevo(pinNuevo) };
  const r = await entrarConCodigo(texto, tipo).catch(() => null);
  if (!r) return { resultado: "error", mensaje: mensajeCodigo("error") };
  if (r.resultado !== "ok" || !r.canje)
    return {
      resultado: r.resultado === "ok" ? "error" : r.resultado,
      mensaje: mensajeCodigo(r.resultado === "ok" ? "error" : r.resultado),
    };
  // Ya entró: el código del QR (si lo había) no se vuelve a ofrecer.
  await tomarCodigoDelQr().catch(() => null);
  let pinGuardado = false;
  if (pinNuevo !== undefined) {
    const prehash = await prehashPropio(r.canje.cliente, pinNuevo).catch(() => null);
    if (prehash) {
      const { error } = await r.canje.cliente.schema("app").rpc("fn_definir_pin", { prehash });
      pinGuardado = !error;
    }
  }
  return { resultado: "ok", tipo, pinGuardado, ...(await adentro(r.canje)) };
}

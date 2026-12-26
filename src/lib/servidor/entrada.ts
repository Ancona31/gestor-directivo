"use server";

import { mensajeIncorrecto, type TipoCodigo } from "@/lib/acceso/codigos";
import { esperaLegible } from "@/lib/acceso/espera";
import { DEMASIADAS_ENTRADAS, PIN_NO_DISPONIBLE } from "@/lib/acceso/configuracion-acceso";
import { problemaPinNuevo } from "@/lib/acceso/pin";
import type { MiEquipo } from "@/lib/acceso/mis-equipos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import {
  buscarPersonas,
  entrarConCodigo,
  entrarConPin,
  esLimiteDeAnonimos,
  revisarCodigo,
  type Canje,
  type Coincidencia,
  type ResultadoCodigo,
  type ResultadoEntrada,
} from "@/lib/servidor/privilegiado/entrada";
import { prehashPropio, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import { SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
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
  | {
      resultado:
        | "incorrecto"
        | "apagado"
        | "terminado"
        | "frenado"
        | "en_espera"
        | "configuracion"
        | "error";
      mensaje: string | null;
    }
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
        : r.motivo === "espera"
          ? "Muchas búsquedas desde esta red. Espera un minuto y vuelve a escribir tu nombre."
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
  } catch (e) {
    if (esLimiteDeAnonimos(e)) return { resultado: "error", mensaje: DEMASIADAS_ENTRADAS };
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
      return { resultado: "demasiados", minutos: minutosHasta(pausadoHasta, 10) };
    case "frenado":
      // 0825: PIN equivocado desde una red frenada para esa persona (no cuenta contra ella).
      return {
        resultado: "frenado",
        mensaje: `Nombre o PIN incorrectos. Desde aquí hubo muchos intentos equivocados con este nombre: el siguiente, ${esperaLegible(pausadoHasta)}.`,
      };
    case "en_espera":
      // 0825: desde esta red todavía no le toca otro intento; el PIN no se comprobó.
      return {
        resultado: "en_espera",
        mensaje: `Desde aquí hubo muchos intentos equivocados con este nombre. Podrás intentar desde aquí ${esperaLegible(pausadoHasta)}; con tu huella o desde otra red (tus datos móviles) entras ya.`,
      };
    case "configuracion":
      return { resultado: "configuracion", mensaje: PIN_NO_DISPONIBLE };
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

// ── Códigos (4 números, atados a la persona: 0816) ───────────────────────────

export interface RespuestaCodigo {
  resultado: ResultadoCodigo | "error";
  nombre: string | null;
  tipo: TipoCodigo | null;
  /** Con «incorrecto»: intentos que le quedan (1–4). */
  restantes: number | null;
  mensaje: string | null;
}

/** Mensaje en línea; «anulado», «vencido» y «usado» tienen pantalla propia. */
function mensajeCodigo(r: ResultadoCodigo | "error", restantes: number | null): string | null {
  if (r === "ok" || r === "anulado" || r === "vencido" || r === "usado") return null;
  if (r === "incorrecto") return mensajeIncorrecto(restantes);
  if (r === "demasiados") return "Demasiados intentos. Espera unos minutos.";
  if (r === "configuracion") return PIN_NO_DISPONIBLE;
  if (r === "sin_hospital") return SIN_HOSPITAL;
  return "No se pudo revisar. Vuelve a intentarlo.";
}

/**
 * «Hola, [nombre]»: revisa el código de 4 números de esa persona (la `ref` de la búsqueda o la del
 * QR) sin gastarlo. El tipo (alta o PIN nuevo) lo dice la base. Un código equivocado cuenta contra
 * esa persona; al quinto, sus códigos se anulan.
 */
export async function revisarCodigoEscrito(ref: string, texto: string): Promise<RespuestaCodigo> {
  const r = await revisarCodigo(String(ref), String(texto)).catch(() => null);
  if (!r)
    return {
      resultado: "error",
      nombre: null,
      tipo: null,
      restantes: null,
      mensaje: mensajeCodigo("error", null),
    };
  return { ...r, mensaje: mensajeCodigo(r.resultado, r.restantes) };
}

export type RespuestaEntradaCodigo =
  | ({ resultado: "ok"; tipo: TipoCodigo; pinGuardado: boolean } & Adentro)
  | {
      resultado: Exclude<ResultadoCodigo, "ok"> | "error";
      restantes: number | null;
      mensaje: string | null;
    };

/**
 * Tras «Hola» (código de alta) o con el PIN nuevo ya escrito dos veces (código de PIN): gasta el
 * código de esa persona, crea la sesión de este navegador y, con el de PIN, guarda el PIN nuevo en
 * esa misma sesión. Sin PIN nuevo, el proxy lleva a /bienvenida a crearlo. `pinGuardado` false: entró,
 * pero el PIN no quedó; el código ya se gastó y la pantalla lo repite con la sesión recién hecha.
 */
export async function entrarConCodigoEscrito(
  ref: string,
  texto: string,
  pinNuevo?: string,
): Promise<RespuestaEntradaCodigo> {
  if (pinNuevo !== undefined && problemaPinNuevo(pinNuevo))
    return { resultado: "error", restantes: null, mensaje: problemaPinNuevo(pinNuevo) };
  let r: Awaited<ReturnType<typeof entrarConCodigo>> | null;
  try {
    r = await entrarConCodigo(String(ref), String(texto));
  } catch (e) {
    if (esLimiteDeAnonimos(e))
      return { resultado: "error", restantes: null, mensaje: DEMASIADAS_ENTRADAS };
    r = null;
  }
  if (!r) return { resultado: "error", restantes: null, mensaje: mensajeCodigo("error", null) };
  if (r.resultado !== "ok" || !r.canje || !r.tipo)
    return {
      resultado: r.resultado === "ok" ? "error" : r.resultado,
      restantes: r.restantes,
      mensaje: mensajeCodigo(r.resultado === "ok" ? "error" : r.resultado, r.restantes),
    };
  let pinGuardado = false;
  if (pinNuevo !== undefined) {
    const prehash = await prehashPropio(r.canje.cliente, pinNuevo).catch(() => null);
    // Sin prehash no se manda nada: el PIN queda sin guardar.
    const sirve = ![null, SIN_CLAVE, SIN_COMPROBAR].includes(prehash);
    if (prehash && sirve) {
      const { error } = await r.canje.cliente.schema("app").rpc("fn_definir_pin", { prehash });
      pinGuardado = !error;
    }
  }
  return { resultado: "ok", tipo: r.tipo, pinGuardado, ...(await adentro(r.canje)) };
}

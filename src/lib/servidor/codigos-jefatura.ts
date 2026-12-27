"use server";

import { refresh } from "next/cache";
import { formatearCodigo, type TipoCodigo } from "@/lib/acceso/codigos";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { codigosParaJefatura, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";

/**
 * Códigos de un solo uso que da la jefatura (0805; docs/especificacion/acceso.md §3 y §4.5): el
 * de alta (7 días) y el de PIN olvidado (10 minutos, con la huella del jefe confirmada hace menos
 * de 5 min). Desde 0816 van atados a la persona; son de 4 números. El código lo genera
 * el servidor y a la base solo va su huella con la pimienta; el código en claro se ve una sola
 * vez, aquí. Corren con la sesión del jefe o del suplente: la base comprueba al jefe, a la persona
 * (su servicio y unidad) y la huella. Mandarlo por Telegram o compartirlo: envio-codigos.ts.
 */

export type ResultadoCodigoJefe =
  { ok: true; codigo: string; venceEn: string } | { ok: false; error: string };

const SIN_JEFATURA = "Tu sesión de jefe terminó. Vuelve a entrar.";
const INTENTOS_23505 = 3;

function mensaje(error: { code?: string; message: string }, tipo: TipoCodigo): string {
  if (error.code === "42501")
    return tipo === "pin" && /huella/i.test(error.message)
      ? "Confirma con tu huella o cara."
      : "Solo el jefe del servicio o su suplente, para alguien de su plantilla.";
  if (error.code === "22023" && /PIN/.test(error.message))
    return "Ya creó su PIN. Si lo olvidó, dale un código de 10 minutos.";
  return "No se pudo crear el código. Vuelve a intentarlo.";
}

async function crear(personaId: string, tipo: TipoCodigo): Promise<ResultadoCodigoJefe> {
  const cliente = await clienteServidor();
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await codigosParaJefatura(cliente);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (codigos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!codigos) return { ok: false, error: SIN_JEFATURA };
    const [{ codigo, huella }] = codigos;
    const args = { p_persona: personaId, p_huella: huella };
    const { data, error } =
      tipo === "alta"
        ? await cliente.schema("app").rpc("fn_nuevo_codigo_alta", args)
        : await cliente.schema("app").rpc("fn_dar_codigo_pin", args);
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: mensaje(error ?? { message: "" }, tipo) };
    refresh();
    return { ok: true, codigo: formatearCodigo(codigo), venceEn: data };
  }
  return { ok: false, error: "No se pudo crear el código. Vuelve a intentarlo." };
}

/** Código nuevo de la hoja (alta) para alguien de la plantilla que aún no crea su PIN. */
export async function nuevoCodigoAlta(personaId: string): Promise<ResultadoCodigoJefe> {
  return crear(personaId, "alta");
}

// «Imprimir códigos para los N» (nuevosCodigosAlta) se retiró: su lugar lo ocupa «Entregar
// códigos a los N que faltan» (envio-codigos.ts::entregarCodigosFaltantes), que además los manda.

/**
 * Código de 10 minutos para crear un PIN nuevo (quien lo olvidó y no trae su teléfono). Antes, la
 * pantalla confirma la huella o cara del jefe (passkeys.ts::verificarCuenta); avisa a la persona.
 */
export async function darCodigoPin(personaId: string): Promise<ResultadoCodigoJefe> {
  return crear(personaId, "pin");
}

/** «Anular este código»: los códigos vigentes de esa persona dejan de servir. */
export async function anularCodigos(personaId: string): Promise<{ ok: boolean }> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_anular_codigo", { p_persona: personaId });
  if (!error) refresh();
  return { ok: !error };
}

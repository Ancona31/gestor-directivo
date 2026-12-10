"use server";

import { refresh } from "next/cache";
import { formatearCodigo, type TipoCodigo } from "@/lib/acceso/codigos";
import { clienteServidor } from "@/lib/datos/servidor";
import { codigosParaJefatura } from "@/lib/servidor/privilegiado/pimienta";

/**
 * Códigos de un solo uso que da la jefatura (0805; docs/especificacion/acceso.md §3 y §4.5): el
 * de alta (7 días) y el de PIN olvidado (10 minutos, con la huella del jefe confirmada hace menos
 * de 5 min). Desde 0816 los dos son de 8 números y van atados a la persona. El código lo genera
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

async function crear(
  personaId: string,
  tipo: TipoCodigo,
  refrescar = true,
): Promise<ResultadoCodigoJefe> {
  const cliente = await clienteServidor();
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await codigosParaJefatura(cliente);
    if (!codigos) return { ok: false, error: SIN_JEFATURA };
    const [{ codigo, huella }] = codigos;
    const args = { p_persona: personaId, p_huella: huella };
    const { data, error } =
      tipo === "alta"
        ? await cliente.schema("app").rpc("fn_nuevo_codigo_alta", args)
        : await cliente.schema("app").rpc("fn_dar_codigo_pin", args);
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: mensaje(error ?? { message: "" }, tipo) };
    if (refrescar) refresh();
    return { ok: true, codigo: formatearCodigo(codigo), venceEn: data };
  }
  return { ok: false, error: "No se pudo crear el código. Vuelve a intentarlo." };
}

/** Código nuevo de la hoja (alta) para alguien de la plantilla que aún no crea su PIN. */
export async function nuevoCodigoAlta(personaId: string): Promise<ResultadoCodigoJefe> {
  return crear(personaId, "alta");
}

/**
 * Códigos nuevos de la hoja para varias personas a la vez («Imprimir códigos para los N» de
 * Jefatura › Accesos): uno por persona, en el orden recibido; el anterior de cada una deja de
 * servir. Si una falla, se detiene y devuelve los que sí salieron con el error.
 */
export async function nuevosCodigosAlta(personas: string[]): Promise<{
  codigos: { persona: string; codigo: string; venceEn: string }[];
  error: string | null;
}> {
  const codigos: { persona: string; codigo: string; venceEn: string }[] = [];
  if (!Array.isArray(personas) || personas.length > 200)
    return { codigos, error: "Hasta 200 personas a la vez." };
  let error: string | null = null;
  for (const persona of personas) {
    if (typeof persona !== "string") continue;
    const r = await crear(persona, "alta", false);
    if (!r.ok) {
      error = r.error;
      break;
    }
    codigos.push({ persona, codigo: r.codigo, venceEn: r.venceEn });
  }
  if (codigos.length) refresh();
  return { codigos, error };
}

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

export interface PersonaAgregada {
  orden: number;
  persona: string;
  nombre: string;
  yaEstaba: boolean;
  /** Código de la hoja (nulo si ya estaba en la plantilla). */
  codigo: string | null;
  venceEn: string | null;
}

/**
 * «Agregar personas»: alta en bloque con lo mínimo (nombre, grupo y fin de rotación opcional) y un
 * código de la hoja por persona nueva. Todo o nada. Quien ya está en la plantilla no recibe código.
 */
export async function agregarPersonas(
  nombres: string[],
  grupo: "medico_base" | "residente",
  fin: string | null,
  telefonos?: (string | null)[],
): Promise<{ ok: true; personas: PersonaAgregada[] } | { ok: false; error: string }> {
  // Con teléfonos (0816), un renglón por persona: no se quitan los vacíos (moverían los renglones).
  const conTelefonos = Array.isArray(telefonos);
  const limpios = nombres
    .map((n) => String(n).replace(/\s+/g, " ").trim())
    .filter((n) => conTelefonos || Boolean(n));
  if (limpios.length === 0 || limpios.length > 200)
    return { ok: false, error: "Pega de 1 a 200 nombres, uno por renglón." };
  if (conTelefonos && telefonos.length !== limpios.length)
    return { ok: false, error: "Un teléfono (o vacío) por persona." };
  const cliente = await clienteServidor();
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await codigosParaJefatura(cliente, limpios.length);
    if (!codigos) return { ok: false, error: SIN_JEFATURA };
    const { data, error } = await cliente.schema("app").rpc("fn_agregar_personas", {
      p_nombres: limpios,
      p_huellas: codigos.map((c) => c.huella),
      p_grupo: grupo,
      p_fin: fin as string,
      ...(conTelefonos
        ? { p_telefonos: telefonos.map((t) => (t ? String(t).slice(0, 30) : "")) }
        : {}),
    });
    if (error?.code === "23505") continue;
    if (error || !data)
      return {
        ok: false,
        error:
          error?.code === "42501"
            ? "Solo el jefe del servicio o su suplente."
            : error?.code === "22023"
              ? error.message
              : "No se pudo agregar. Vuelve a intentarlo.",
      };
    refresh();
    return {
      ok: true,
      personas: data.map((f) => ({
        orden: f.orden,
        persona: f.persona,
        nombre: f.nombre,
        yaEstaba: f.ya_estaba,
        codigo: f.ya_estaba ? null : formatearCodigo(codigos[f.orden - 1].codigo),
        venceEn: f.vence_en,
      })),
    };
  }
  return { ok: false, error: "No se pudo agregar. Vuelve a intentarlo." };
}

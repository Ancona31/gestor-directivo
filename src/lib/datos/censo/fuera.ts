/**
 * "Fuera de la unidad" (0166): envoltorios tipados de app.fn_sale_de_unidad, fn_regreso_a_unidad,
 * fn_deshacer_salida_unidad y fn_configurar_alerta_fuera. Con el cliente de la sesión de quien
 * captura: la base valida servicio, rol, reglas y RLS. Nunca con la clave de servicio.
 */
import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { MotivoSalidaUnidad, SalidaDeUnidad } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

type FuncionesApp = Database["app"]["Functions"];

async function llamar<N extends keyof FuncionesApp>(
  cliente: ClienteSupabase,
  nombre: N,
  args: FuncionesApp[N]["Args"],
): Promise<unknown> {
  const rpc = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string } | null;
  }>;
  const { data, error } = await rpc.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data;
}

export type ResultadoSalidaUnidad = SalidaDeUnidad & {
  estancia_id: string;
  cama?: string | null;
  repetida?: boolean;
  repetido?: boolean;
};

/** Sale de la unidad. `salioEn` omitido = ahora (lo pone la base). Idempotente por `clave`. */
export async function salirDeUnidad(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    destino: string;
    motivo: MotivoSalidaUnidad;
    motivoTexto?: string;
    salioEn?: string;
    clave?: string;
  },
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: d.destino,
    p_motivo: d.motivo,
    ...(d.motivoTexto ? { p_motivo_texto: d.motivoTexto } : {}),
    ...(d.salioEn ? { p_salio_en: d.salioEn } : {}),
    ...(d.clave ? { p_clave_idempotencia: d.clave } : {}),
  })) as ResultadoSalidaUnidad;
}

/** Regresó. `regresoEn` omitido = ahora. Idempotente por `clave`. */
export async function regresarAUnidad(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: { regresoEn?: string; clave?: string } = {},
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_regreso_a_unidad", {
    p_estancia: estanciaId,
    ...(d.regresoEn ? { p_regreso_en: d.regresoEn } : {}),
    ...(d.clave ? { p_clave_idempotencia: d.clave } : {}),
  })) as ResultadoSalidaUnidad;
}

/** Deshace la salida (no ocurrió) o el regreso (sigue fuera) en su plazo. */
export async function deshacerSalidaUnidad(
  cliente: ClienteSupabase,
  salidaId: string,
  que: "salida" | "regreso",
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_deshacer_salida_unidad", {
    p_salida: salidaId,
    p_que: que,
  })) as ResultadoSalidaUnidad;
}

/** Solo el jefe: horas fuera a partir de las cuales se resalta (1 a 72). */
export async function configurarAlertaFuera(
  cliente: ClienteSupabase,
  horas: number,
): Promise<number> {
  return Number(await llamar(cliente, "fn_configurar_alerta_fuera", { p_horas: horas }));
}

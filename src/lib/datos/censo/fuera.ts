/**
 * "Fuera de la unidad" (0166, 0191): envoltorios tipados de app.fn_sale_de_unidad,
 * fn_regreso_a_unidad, fn_deshacer_salida_unidad, fn_liberar_cama_fuera, fn_deshacer_liberar_cama
 * y fn_configurar_alerta_fuera. Con el cliente de la sesión de quien
 * captura: la base valida servicio, rol, reglas y RLS. Nunca con la clave de servicio.
 */
import type { Database, Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CamaVista, MotivoSalidaUnidad, SalidaDeUnidad } from "@/lib/dominio/censo";
import { conUnReintento } from "@/lib/datos/errores";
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
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await conUnReintento(() => rpc.call(cliente.schema("app"), nombre, args));
  if (error) throw errorCenso(error);
  return data;
}

export type ResultadoSalidaUnidad = SalidaDeUnidad & {
  estancia_id: string;
  cama?: string | null;
  repetida?: boolean;
  repetido?: boolean;
  /** false: ya estaba así, no hay qué deshacer (1431). */
  cambio?: boolean;
};

/**
 * Sale de la unidad. `salioEn` omitido = ahora (lo pone la base). `guardaCama`: con cama propia es
 * obligatorio (true = apartada, false = se libera). `cama`: la que se veía; solo se libera esa (1376). Idempotente por `clave`.
 */
export async function salirDeUnidad(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    destino: string;
    motivo: MotivoSalidaUnidad;
    motivoTexto?: string;
    salioEn?: string;
    clave?: string;
    guardaCama?: boolean;
    cama?: string;
    /** La cama que se veía al abrir: solo se compara si se libera (1431). */
    visto?: { cama: CamaVista };
  },
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: d.destino,
    p_motivo: d.motivo,
    ...(d.motivoTexto ? { p_motivo_texto: d.motivoTexto } : {}),
    ...(d.salioEn ? { p_salio_en: d.salioEn } : {}),
    ...(d.clave ? { p_clave_idempotencia: d.clave } : {}),
    ...(d.guardaCama !== undefined ? { p_guarda_cama: d.guardaCama } : {}),
    ...(d.cama ? { p_cama: d.cama } : {}),
    ...(d.visto ? { p_visto: d.visto as unknown as Json } : {}),
  })) as ResultadoSalidaUnidad;
}

/**
 * Regresó. `regresoEn` omitido = ahora. Si su cama se liberó, pide `cama` (la valida la regla de
 * cama única) o `enEspera`. Idempotente por `clave`.
 */
export async function regresarAUnidad(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    regresoEn?: string;
    clave?: string;
    cama?: string;
    enEspera?: boolean;
    visto?: { cama: CamaVista };
  } = {},
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_regreso_a_unidad", {
    p_estancia: estanciaId,
    ...(d.regresoEn ? { p_regreso_en: d.regresoEn } : {}),
    ...(d.clave ? { p_clave_idempotencia: d.clave } : {}),
    ...(d.cama ? { p_cama: d.cama } : {}),
    ...(d.enEspera ? { p_en_espera: true } : {}),
    ...(d.visto ? { p_visto: d.visto as unknown as Json } : {}),
  })) as ResultadoSalidaUnidad;
}

/**
 * Libera esa cama, apartada de quien sigue fuera (ficha o "Liberar y usar"). Si ya está en otra, no cambia nada y lo dice
 * (1376). Idempotente por clave.
 */
export async function liberarCamaFuera(
  cliente: ClienteSupabase,
  estanciaId: string,
  cama: string,
  clave?: string,
  visto?: { cama: CamaVista },
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_liberar_cama_fuera", {
    p_estancia: estanciaId,
    p_cama: cama,
    ...(clave ? { p_clave_idempotencia: clave } : {}),
    ...(visto ? { p_visto: visto as unknown as Json } : {}),
  })) as ResultadoSalidaUnidad;
}

/** Deshace la liberación (10 min) si la cama sigue libre. */
export async function deshacerLiberarCama(
  cliente: ClienteSupabase,
  salidaId: string,
): Promise<ResultadoSalidaUnidad> {
  return (await llamar(cliente, "fn_deshacer_liberar_cama", {
    p_salida: salidaId,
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

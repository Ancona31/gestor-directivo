/**
 * Laboratorios por batería (0145) con el cliente de la sesión: la base valida servicio, ámbito,
 * RLS, fecha de toma (obligatoria, no futura, del internamiento) y valores.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { BateriaLeida, EntradaBateria } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

async function rpc<T>(
  cliente: ClienteSupabase,
  nombre: string,
  args: Record<string, unknown>,
): Promise<T> {
  const llamar = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await llamar.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data as T;
}

export interface ResultadoBateria {
  bateriaId: string;
  /** true: esa clave ya se había guardado (reintento); no se tocó nada. */
  repetido: boolean;
  tomadoEn: string;
  contexto: "prequirurgico" | "posquirurgico" | "control";
  laboratorioId: string | null;
  otros: string[];
  alertas: { clave: "hb_posquirurgica_baja" | "valorar_transfusion"; nueva: boolean }[];
}

/**
 * Guarda la batería completa en UNA llamada (atómica). `clave`: UUID generado al abrir la
 * captura; repetir con la misma clave devuelve la batería ya guardada sin duplicar.
 */
export async function capturarBateria(
  cliente: ClienteSupabase,
  estanciaId: string,
  entrada: EntradaBateria,
  clave: string,
): Promise<ResultadoBateria> {
  const r = await rpc<{
    bateria_id: string;
    repetido: boolean;
    tomado_en: string;
    contexto: ResultadoBateria["contexto"];
    laboratorio_id: string | null;
    otros: string[];
    alertas: ResultadoBateria["alertas"];
  }>(cliente, "fn_capturar_bateria", {
    p_estancia: estanciaId,
    p_tomado_en: entrada.tomadoEn,
    p_clave_idempotencia: clave,
    p_fijos: entrada.fijos,
    p_otros: entrada.otros,
    p_con_hora: entrada.conHora,
    ...(entrada.contexto ? { p_contexto: entrada.contexto } : {}),
  });
  return {
    bateriaId: r.bateria_id,
    repetido: r.repetido,
    tomadoEn: r.tomado_en,
    contexto: r.contexto,
    laboratorioId: r.laboratorio_id,
    otros: r.otros,
    alertas: r.alertas,
  };
}

/** Baterías del internamiento, la toma más reciente primero (app.baterias_de). */
export async function leerBaterias(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<BateriaLeida[]> {
  return rpc(cliente, "baterias_de", { p_estancia: estanciaId });
}

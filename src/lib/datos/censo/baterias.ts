/**
 * Laboratorios por batería (0145) con el cliente de la sesión: la base valida servicio, ámbito,
 * RLS, fecha de toma (obligatoria, no futura, del internamiento) y valores.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  BateriaLeida,
  EntradaBateria,
  LabAbierto,
  LabEnTexto,
  PendienteDeLaCaptura,
} from "@/lib/dominio/censo";
import type { HistoricoCrudo } from "@/lib/dominio/historico-labs";
import type { Json } from "@/tipos/bd";
import { errorCenso } from "./errores";
import type { VistoParaLaBase } from "./operaciones";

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
  /** El pendiente que se recababa (0593): si se cerró y, si no, qué le falta. */
  pendiente: PendienteDeLaCaptura | null;
  /** Pendientes de laboratorio que siguen abiertos en el internamiento, con lo que les falta. */
  labsAbiertos: LabAbierto[];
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
  /** El pendiente que se recaba (0593): la base cierra ESE pendiente con lo suyo. */
  pendienteId?: string | null,
  /** Lo que se veía: si otra persona lo cambió, no se guarda (1463). Sin él, solo agrega la toma. */
  visto?: VistoParaLaBase,
): Promise<ResultadoBateria> {
  const r = await rpc<{
    bateria_id: string;
    repetido: boolean;
    tomado_en: string;
    contexto: ResultadoBateria["contexto"];
    laboratorio_id: string | null;
    otros: string[];
    alertas: ResultadoBateria["alertas"];
    pendiente?: PendienteDeLaCaptura | null;
    labs_abiertos?: LabAbierto[];
  }>(cliente, "fn_capturar_bateria", {
    p_estancia: estanciaId,
    p_tomado_en: entrada.tomadoEn,
    p_clave_idempotencia: clave,
    p_fijos: entrada.fijos,
    p_otros: entrada.otros,
    p_con_hora: entrada.conHora,
    ...(entrada.contexto ? { p_contexto: entrada.contexto } : {}),
    ...(pendienteId ? { p_pendiente: pendienteId } : {}),
    ...(visto ? { p_visto: visto as unknown as Json } : {}),
  });
  return {
    bateriaId: r.bateria_id,
    repetido: r.repetido,
    tomadoEn: r.tomado_en,
    contexto: r.contexto,
    laboratorioId: r.laboratorio_id,
    otros: r.otros,
    alertas: r.alertas,
    pendiente: r.pendiente ?? null,
    labsAbiertos: r.labs_abiertos ?? [],
  };
}

/**
 * «Pasar a laboratorios» (pedido 98): lo que se había cerrado como texto entra como una toma nueva, con lo mismo que
 * una captura (avisos, «Corregir…»). Si otra persona ya pasó esa parte, la base lo dice y no guarda nada. `clave`:
 * repetirla con lo mismo no duplica; si lo guardado ya se deshizo o se corrigió, falla con `conflicto_version`.
 * `texto`: de cuál de las veces que se anotó; su momento, tal cual lo dio la base.
 */
export async function pasarALaboratorios(
  cliente: ClienteSupabase,
  texto: Pick<LabEnTexto, "pendiente_id" | "anotado_en">,
  entrada: EntradaBateria,
  clave: string,
): Promise<{ bateriaId: string }> {
  const r = await rpc<{ bateria_id: string }>(cliente, "fn_pasar_a_laboratorios", {
    p_pendiente: texto.pendiente_id,
    p_anotado_en: texto.anotado_en,
    p_tomado_en: entrada.tomadoEn,
    p_clave_idempotencia: clave,
    p_fijos: entrada.fijos,
    p_otros: entrada.otros,
  });
  return { bateriaId: r.bateria_id };
}

/** Lo cerrado como texto que falta por pasar a laboratorios, lo último anotado primero. */
export async function leerLabsEnTexto(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<LabEnTexto[]> {
  return rpc(cliente, "labs_en_texto", { p_estancia: estanciaId });
}

/** Baterías del internamiento, la toma más reciente primero (app.baterias_de). */
export async function leerBaterias(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<BateriaLeida[]> {
  return rpc(cliente, "baterias_de", { p_estancia: estanciaId });
}

/**
 * Histórico de laboratorios del internamiento (0710): todo lo capturado, también lo anulado (para
 * la tabla, tachado), los «otros», las cirugías y la configuración del servicio. null si el
 * internamiento no es del servicio de la sesión.
 */
export async function leerHistoricoLaboratorios(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<HistoricoCrudo | null> {
  return rpc(cliente, "historico_laboratorios", { p_estancia: estanciaId });
}

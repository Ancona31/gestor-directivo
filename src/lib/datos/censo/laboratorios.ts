/**
 * Laboratorios personalizados (ronda 3, 0077–0079): nombre, valor y unidad libres, con fecha de
 * toma; corregir o anular sin delete; no entran al semáforo. Con el cliente de la sesión
 * (`clienteServidor()`): la base valida servicio, ámbito y RLS. Lo captura cualquiera con
 * captura en el servicio (personal o jefe), como los laboratorios fijos.
 */
import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { LabPersonalizado, SugerenciaLaboratorio } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

export type FilaLabPersonalizado =
  Database["public"]["Tables"]["laboratorios_personalizados"]["Row"];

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

const sinVacios = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

export interface EntradaLaboratorio {
  nombre: string;
  /** Tal como se lee: "1450", "negativo", "1:160", "< 0.01". */
  valor: string;
  unidad?: string | null;
  /** Fecha y hora de toma; por omisión, ahora. */
  tomadoEn?: Date | string;
}

const iso = (d: Date | string | undefined) => (d instanceof Date ? d.toISOString() : d);

/** Agrega un laboratorio. `clave`: UUID generado al abrir el formulario (repetir no duplica). */
export async function agregarLaboratorio(
  cliente: ClienteSupabase,
  estanciaId: string,
  entrada: EntradaLaboratorio,
  clave?: string,
): Promise<FilaLabPersonalizado> {
  return rpc(
    cliente,
    "fn_agregar_laboratorio",
    sinVacios({
      p_estancia: estanciaId,
      p_nombre: entrada.nombre,
      p_valor: entrada.valor,
      p_unidad: entrada.unidad,
      p_tomado_en: iso(entrada.tomadoEn),
      p_clave_idempotencia: clave,
    }),
  );
}

/**
 * Corrige un laboratorio: se manda completo (sin unidad = se quita). Con `versionLeida`, falla
 * con conflicto de versión si alguien lo cambió mientras tanto. Lo anterior queda en la bitácora.
 */
export async function corregirLaboratorio(
  cliente: ClienteSupabase,
  laboratorioId: string,
  entrada: EntradaLaboratorio,
  versionLeida?: number,
): Promise<FilaLabPersonalizado> {
  return rpc(
    cliente,
    "fn_corregir_laboratorio_personalizado",
    sinVacios({
      p_laboratorio: laboratorioId,
      p_nombre: entrada.nombre,
      p_valor: entrada.valor,
      p_unidad: entrada.unidad,
      p_tomado_en: iso(entrada.tomadoEn),
      p_version_leida: versionLeida,
    }),
  );
}

/** Anula una captura equivocada (con motivo; no se borra). Repetir no hace nada. */
export async function anularLaboratorioPersonalizado(
  cliente: ClienteSupabase,
  laboratorioId: string,
  motivo: string,
): Promise<FilaLabPersonalizado> {
  return rpc(cliente, "fn_anular_laboratorio_personalizado", {
    p_laboratorio: laboratorioId,
    p_motivo: motivo,
  });
}

/** Ficha: la lista completa, el más reciente primero (los anulados solo si se piden). */
export async function leerLaboratoriosPersonalizados(
  cliente: ClienteSupabase,
  estanciaId: string,
  incluirAnulados = false,
): Promise<LabPersonalizado[]> {
  return rpc(cliente, "laboratorios_personalizados_de", {
    p_estancia: estanciaId,
    p_incluir_anulados: incluirAnulados,
  });
}

/**
 * Sugerencias de nombre y unidad: lo usado en el servicio en el último año (hasta 30, el más
 * usado primero). Se piden una vez al abrir el formulario y se filtran en el cliente con
 * `filtrarSugerencias`.
 */
export async function leerSugerenciasLaboratorio(
  cliente: ClienteSupabase,
  prefijo?: string,
): Promise<SugerenciaLaboratorio[]> {
  return rpc(cliente, "sugerencias_laboratorio", sinVacios({ p_prefijo: prefijo }));
}

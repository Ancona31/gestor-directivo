/**
 * «Mi vista» del censo (0290): lectura y guardado con la sesión de quien llama. La base decide de
 * quién es (la persona y el servicio de la sesión); aquí no viaja ningún id. Solo presentación.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Json } from "@/tipos/bd";
import type { PestanaCenso } from "@/lib/dominio/censo/vista";

export interface MiVistaCenso {
  /** Lo guardado (sin normalizar; la app lo normaliza contra la oficial). null = copia de la oficial. */
  vista: unknown;
  pestana: PestanaCenso;
  /**
   * false solo sin persona en la sesión (sin nombre elegido). En la computadora del piso se guarda a
   * nombre de quien la desbloqueó, igual que en su teléfono (0351).
   */
  editable: boolean;
}

export const MI_VISTA_SIN_GUARDAR: MiVistaCenso = {
  vista: null,
  pestana: "oficial",
  editable: false,
};

export async function leerMiVista(cliente: ClienteSupabase): Promise<MiVistaCenso> {
  const { data, error } = await cliente.schema("app").rpc("fn_mi_vista_censo");
  if (error || !data || typeof data !== "object" || Array.isArray(data))
    return MI_VISTA_SIN_GUARDAR;
  const d = data as Record<string, unknown>;
  return {
    vista: d.vista ?? null,
    pestana: d.pestana === "mi_vista" ? "mi_vista" : "oficial",
    editable: d.editable === true,
  };
}

export class ErrorVista extends Error {
  constructor(
    readonly codigo: "sin_permiso" | "invalida" | "otro",
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorVista";
  }
}

function error(e: { code?: string } | null): ErrorVista {
  if (e?.code === "42501")
    return new ErrorVista("sin_permiso", "Elige tu nombre para guardar tu vista.");
  if (e?.code === "23514" || e?.code === "22023")
    return new ErrorVista("invalida", "Esa vista no es válida.");
  return new ErrorVista("otro", "No se pudo guardar tu vista. Revisa la conexión.");
}

/** Guarda la vista propia; null = «Restablecer a la oficial». */
export async function guardarMiVista(
  cliente: ClienteSupabase,
  vista: object | null,
): Promise<void> {
  const { error: e } = await cliente
    .schema("app")
    .rpc("fn_guardar_vista_censo", { p_vista: (vista ?? null) as Json });
  if (e) throw error(e);
}

export async function guardarPestana(
  cliente: ClienteSupabase,
  pestana: PestanaCenso,
): Promise<void> {
  const { error: e } = await cliente
    .schema("app")
    .rpc("fn_guardar_pestana_censo", { p_pestana: pestana });
  if (e) throw error(e);
}

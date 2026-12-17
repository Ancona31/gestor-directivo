/**
 * Pase de visita (0480): envoltorios de las funciones de la base, con la sesión de quien mira.
 * La base toma el servicio de la sesión y busca la estancia dentro de él; aquí solo se arma la
 * llamada y se traduce el error. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { leerLecturaPase, type LecturaPase } from "@/lib/dominio/pase/pase";
import type { DatosHistorialPase } from "@/lib/dominio/pase/historial";
import { leerAdjuntos, leerHistorialPendientes } from "@/lib/datos/censo/adjuntos";
import { leerHistoricoLaboratorios } from "@/lib/datos/censo/baterias";

/** Vistos de hoy, «Lo último» de cada paciente y lo de ayer (`app.pase_de_visita()`). */
export async function leerPaseDeVisita(cliente: ClienteSupabase): Promise<LecturaPase> {
  const { data, error } = await cliente.schema("app").rpc("pase_de_visita");
  if (error) throw errorCenso(error);
  return leerLecturaPase(data);
}

export interface VistoMarcado {
  id: string;
  estanciaId: string;
  vistoEn: string;
  /** Ya lo había visto hoy (doble toque u otro aparato): es el mismo visto. */
  repetida: boolean;
}

function vistoDe(data: unknown): VistoMarcado {
  const r = (data ?? {}) as {
    visto?: { id?: string; estancia_id?: string; visto_en?: string };
    repetida?: boolean;
  };
  return {
    id: r.visto?.id ?? "",
    estanciaId: r.visto?.estancia_id ?? "",
    vistoEn: r.visto?.visto_en ?? new Date().toISOString(),
    repetida: r.repetida === true,
  };
}

/** «Visto en pase de visita» de quien mira, hoy. Idempotente por clave y por día. */
export async function marcarVistoPase(
  cliente: ClienteSupabase,
  estanciaId: string,
  aparato: "telefono" | "computadora" | null,
  clave: string,
): Promise<VistoMarcado> {
  const { data, error } = await cliente.schema("app").rpc("fn_pase_visto", {
    p_estancia: estanciaId,
    ...(aparato ? { p_aparato: aparato } : {}),
    p_clave_idempotencia: clave,
  });
  if (error) throw errorCenso(error);
  return vistoDe(data);
}

/** «Deshacer» del visto: lo anula (no lo borra). Quien lo marcó o el jefe, 10 minutos. */
export async function anularVistoPase(cliente: ClienteSupabase, vistoId: string): Promise<void> {
  const { error } = await cliente.schema("app").rpc("fn_pase_anular_visto", { p_visto: vistoId });
  if (error) throw errorCenso(error);
}

/** Vistos de un paciente (todos los días), para el «Registro» de la ficha. */
export async function leerVistosDe(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<{ visto_en: string; por: string | null }[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("pase_vistos_de", { p_estancia: estanciaId });
  if (error) throw errorCenso(error);
  return Array.isArray(data)
    ? (data as { visto_en?: unknown; por?: unknown }[]).flatMap((v) =>
        typeof v?.visto_en === "string"
          ? [{ visto_en: v.visto_en, por: typeof v.por === "string" ? v.por : null }]
          : [],
      )
    : [];
}

/**
 * Historial del internamiento para el pase (p16): lo que ya se lee en la ficha, junto. Pendientes
 * cerrados con su resultado y fotos (`app.historial_pendientes`), estudios y documentos
 * (`app.adjuntos_de_estancia`), tomas de laboratorio y cirugías (`app.historico_laboratorios`) y
 * los cambios de estado (`estancia_estados`, con la RLS de la sesión). Sin funciones nuevas: si una
 * parte no se puede leer, el historial sale con lo demás.
 */
export async function leerHistorialDelPase(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<DatosHistorialPase> {
  const [historial, adjuntos, labs, estados] = await Promise.all([
    leerHistorialPendientes(cliente, estanciaId),
    leerAdjuntos(cliente, estanciaId).catch(() => null),
    leerHistoricoLaboratorios(cliente, estanciaId).catch(() => null),
    cliente
      .from("estancia_estados")
      .select("estado, desde, motivo, manual")
      .eq("estancia_id", estanciaId)
      .order("desde", { ascending: false })
      .limit(200)
      .then(
        (r) => (r.error ? null : (r.data ?? [])),
        () => null,
      ),
  ]);
  return {
    historial,
    adjuntos,
    labs,
    estados: estados
      ? estados.map((e) => ({
          estado: String(e.estado),
          desde: e.desde,
          motivo: e.motivo ?? null,
          manual: e.manual === true,
        }))
      : null,
  };
}

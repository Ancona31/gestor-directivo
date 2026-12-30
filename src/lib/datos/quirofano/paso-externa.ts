/**
 * Paso al censo del paciente de consulta externa (encargo E3 de Quirófano, 0951): lo que la
 * pantalla de ingreso de PISO («De la consulta externa») llamará cuando pregunte para qué se
 * ingresa. Quirófano no toca esa pantalla; entrega estas dos llamadas, con el cliente de la sesión
 * (el servicio y la unidad los pone la base).
 *
 *  - leerCirugiasLigables(nss, agregado)  `app.cirugias_ligables`: las cirugías de ese paciente (en
 *        la unidad y el servicio de la sesión) que se pueden ligar: programadas (para operarse, con
 *        su día, turno y hora), suspendidas de consulta externa que esperan fecha (1528) o realizadas (posoperado). Lista vacía si no hay o el NSS no sirve.
 *  - ligarCirugia(estancia, cirugía)      `app.fn_ligar_cirugia`: liga una a la estancia recién
 *        ingresada del mismo paciente. La base deja al paciente «Programado» (con su fecha en la
 *        preparación) o «En evolución · Vigilancia posquirúrgica» (posoperado).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";

export type ParaQueSeLiga = "operarse" | "posoperado";

export interface CirugiaLigable {
  cirugiaId: string;
  version: number;
  origen: "externa" | "urgencia";
  para: ParaQueSeLiga;
  diagnostico: { cie10: string | null; texto: string | null };
  procedimiento: { cie9: string | null; texto: string | null };
  cirujano: { id: string; nombre: string } | null;
  /** «3 de diciembre, turno matutino, primera hora» (si está programada). */
  programada: { fecha: string; turno: string | null; inicio: string; texto: string } | null;
  /** 1528: se suspendió y espera fecha; ligada, se reprograma esa misma. */
  suspendida?: {
    fecha: string;
    causa: string | null;
    /** Null si no se sabe. */
    lado?: string | null;
    /** Lleva material y ya no está pedido: el ingreso lo pregunta. */
    faltaMaterial: boolean;
  } | null;
  cerradaEn: string | null;
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const objeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Una fila de `app.cirugias_ligables` (0951). */
export function cirugiaLigableDeLaBase(crudo: unknown): CirugiaLigable | null {
  const c = objeto(crudo);
  const id = c ? texto(c.cirugia_id) : null;
  if (!c || !id) return null;
  const dx = objeto(c.diagnostico) ?? {};
  const op = objeto(c.procedimiento) ?? {};
  const cj = objeto(c.cirujano);
  const pr = objeto(c.programada);
  const su = objeto(c.suspendida);
  return {
    cirugiaId: id,
    version: typeof c.version === "number" ? c.version : 1,
    origen: c.origen === "urgencia" ? "urgencia" : "externa",
    para: c.para === "posoperado" ? "posoperado" : "operarse",
    diagnostico: { cie10: texto(dx.cie10), texto: texto(dx.texto) },
    procedimiento: { cie9: texto(op.cie9), texto: texto(op.texto) },
    cirujano: cj ? { id: texto(cj.id) ?? "", nombre: texto(cj.nombre) ?? "" } : null,
    programada: pr
      ? {
          fecha: texto(pr.fecha) ?? "",
          turno: texto(pr.turno),
          inicio: texto(pr.inicio) ?? "",
          texto: texto(pr.texto) ?? "",
        }
      : null,
    suspendida: su
      ? {
          fecha: texto(su.fecha) ?? "",
          causa: texto(su.causa),
          lado: texto(su.lado),
          faltaMaterial: su.falta_material === true,
        }
      : null,
    cerradaEn: texto(c.cerrada_en),
  };
}

export async function leerCirugiasLigables(
  cliente: ClienteSupabase,
  nss: string,
  agregado: string | null,
): Promise<CirugiaLigable[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugias_ligables", { p_nss: nss, p_agregado: agregado ?? undefined });
  if (error) throw new Error("No se pudieron leer las cirugías del paciente.");
  return (Array.isArray(data) ? data : [])
    .map(cirugiaLigableDeLaBase)
    .filter((c): c is CirugiaLigable => c !== null);
}

export async function ligarCirugia(
  cliente: ClienteSupabase,
  estanciaId: string,
  cirugiaId: string,
  version?: number,
): Promise<{ estadoPaciente: string; programada: string | null }> {
  const { data, error } = await cliente.schema("app").rpc("fn_ligar_cirugia", {
    p_estancia: estanciaId,
    p_cirugia: cirugiaId,
    p_version: version,
  });
  if (error) throw new Error(error.message || "No se pudo ligar la cirugía.");
  const r = objeto(data) ?? {};
  const pr = objeto(r.programada);
  return {
    estadoPaciente: texto(r.estado_paciente) ?? "",
    programada: pr ? texto(pr.texto) : null,
  };
}

/**
 * Lo de Quirófano que Piso muestra del paciente (encargos E1 y Q3B): cirugías realizadas,
 * programación viva y suspensión vigente de las estancias del censo. Lee con la sesión de quien
 * mira: la RLS de `cirugias`, `cirugia_suspensiones` y los catálogos limita todo al servicio de la
 * sesión, y `app.cirugia_programada_de` toma el servicio de la sesión en su primera línea. Si algo
 * falla, el censo se ve igual, sin esta parte.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerResolverProcedimiento } from "@/lib/datos/procedimiento-oficial";
import {
  armarQuirofanoEnPiso,
  type CirugiaLeida,
  type ProgramacionEnPiso,
  type QuirofanoEnPiso,
  type SuspensionEnPiso,
} from "@/lib/dominio/censo/quirofano-en-piso";

const CAMPOS =
  "id, estancia_id, estado, origen, entrada_quirofano, salida_quirofano, cerrada_en, requiere_material, " +
  "procedimiento_realizado_texto, procedimiento_realizado_cie9, procedimiento_realizado_id, " +
  "procedimiento_planeado_texto, procedimiento_planeado_cie9, procedimiento_planeado_id";

interface FilaCirugia {
  id: string;
  estancia_id: string | null;
  estado: string;
  origen: string;
  entrada_quirofano: string | null;
  salida_quirofano: string | null;
  cerrada_en: string | null;
  requiere_material: boolean | null;
  procedimiento_realizado_texto: string | null;
  procedimiento_realizado_cie9: string | null;
  procedimiento_realizado_id: string | null;
  procedimiento_planeado_texto: string | null;
  procedimiento_planeado_cie9: string | null;
  procedimiento_planeado_id: string | null;
}

export async function leerQuirofanoEnPiso(
  cliente: ClienteSupabase,
  pacientes: readonly {
    estancia_id: string;
    estado?: string | null;
    cirugia?: { estado?: string | null } | null;
  }[],
): Promise<Map<string, QuirofanoEnPiso>> {
  if (!pacientes.length) return new Map();
  try {
    const estancias = pacientes.map((p) => p.estancia_id);
    const programados = pacientes
      .filter((p) => p.estado === "programado" || p.cirugia?.estado === "programada")
      .map((p) => p.estancia_id);
    const [cx, programaciones] = await Promise.all([
      cliente
        .from("cirugias")
        .select(CAMPOS)
        .in("estancia_id", estancias)
        .in("estado", ["realizada", "suspendida", "cancelada", "programada"]),
      Promise.all(
        programados.map(async (id) => {
          const { data } = await cliente
            .schema("app")
            .rpc("cirugia_programada_de", { p_estancia: id });
          const p = data as unknown as ProgramacionEnPiso | null;
          return p?.texto ? ([id, p] as const) : null;
        }),
      ),
    ]);
    const todas = (cx.data ?? []) as unknown as FilaCirugia[];
    const filas = todas.filter((f) => f.estado !== "programada");
    const vivas = new Map(programaciones.filter((x) => x !== null));
    await ponerCirugiaProgramada(
      cliente,
      todas.filter((f) => f.estado === "programada"),
      vivas,
    );
    const noRealizadas = filas.filter((f) => f.estado !== "realizada").map((f) => f.id);
    const realizado = (f: FilaCirugia) => ({
      texto: f.procedimiento_realizado_texto,
      id: f.procedimiento_realizado_id,
      cie9: f.procedimiento_realizado_cie9,
    });
    const planeado = (f: FilaCirugia) => ({
      texto: f.procedimiento_planeado_texto,
      id: f.procedimiento_planeado_id,
      cie9: f.procedimiento_planeado_cie9,
    });
    const [resolver, sus] = await Promise.all([
      leerResolverProcedimiento(
        cliente,
        filas.flatMap((f) => [realizado(f), planeado(f)]),
      ),
      noRealizadas.length
        ? cliente
            .from("cirugia_suspensiones")
            .select("cirugia_id, tipo, causa, registrada_en")
            .in("cirugia_id", noRealizadas)
            .is("anulada_en", null)
            .is("resuelta_en", null)
        : null,
    ]);
    const cirugias: CirugiaLeida[] = filas.map((f) => ({
      id: f.id,
      estancia_id: f.estancia_id,
      estado: f.estado,
      origen: f.origen,
      entrada_quirofano: f.entrada_quirofano,
      salida_quirofano: f.salida_quirofano,
      cerrada_en: f.cerrada_en,
      requiere_material: f.requiere_material,
      // Lo realizado (el cierre copia lo planeado si «fue la planeada»); si no hay, lo planeado.
      // Sin complemento, el nombre oficial de su código (1137), nunca la lista del servicio.
      procedimiento: resolver(realizado(f)).nombre || resolver(planeado(f)).nombre || null,
    }));
    return armarQuirofanoEnPiso(
      cirugias,
      ((sus?.data ?? []) as unknown as SuspensionEnPiso[]).filter(
        (s) => s.tipo === "suspendida" || s.tipo === "cancelada",
      ),
      vivas,
    );
  } catch {
    return new Map();
  }
}

/**
 * El id de la cirugía de cada programación viva (para «Imprimir hoja quirúrgica»): la cirugía
 * programada de la estancia cuya programación sin liberar empieza a la hora que dio
 * `app.cirugia_programada_de` (la misma que elige la base). Lee con la RLS del servicio de la sesión.
 */
async function ponerCirugiaProgramada(
  cliente: ClienteSupabase,
  programadas: readonly FilaCirugia[],
  vivas: Map<string, ProgramacionEnPiso>,
): Promise<void> {
  const ids = programadas.filter((f) => f.estancia_id && vivas.has(f.estancia_id)).map((f) => f.id);
  if (!ids.length) return;
  const { data } = await cliente
    .from("programaciones_quirofano")
    .select("cirugia_id, inicio")
    .in("cirugia_id", ids)
    .is("liberada_en", null);
  const estanciaDe = new Map(programadas.map((f) => [f.id, f.estancia_id]));
  for (const x of (data ?? []) as { cirugia_id: string; inicio: string }[]) {
    const estancia = estanciaDe.get(x.cirugia_id);
    const p = estancia ? vivas.get(estancia) : undefined;
    if (p && Date.parse(x.inicio) === Date.parse(p.inicio)) p.cirugia_id = x.cirugia_id;
  }
}

/**
 * Las cirugías de Piso que se suspendieron o cancelaron (Quirófano, 0940/0941), para el bloque de
 * Quirófano del Resumen de piso: el día quirúrgico que tenían (su programación liberada), el
 * paciente y su cama, el procedimiento planeado, la causa oficial con la nota, quién y cuándo, y el
 * día al que se reprogramó (si ya). Solo lee, con la sesión de quien mira: la RLS de
 * `programaciones_quirofano`, `cirugia_suspensiones`, `cirugias`, `estancias`, `pacientes` y
 * `personal` limita todo al servicio de la sesión. Nada cambia en Quirófano. Si algo falla, el
 * Resumen se ve como antes, sin esta parte.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fechaDelDia } from "@/lib/dominio/hoy/programacion";
import type { SuspensionDelPiso } from "@/lib/dominio/hoy/tablero";

interface FilaSuspension {
  id: string;
  cirugia_id: string;
  programacion_id: string | null;
  tipo: string;
  causa: string;
  detalle: string | null;
  que_falta: string | null;
  registrada_por: string;
  registrada_en: string;
  reprogramada_en_id: string | null;
}

interface FilaCirugia {
  id: string;
  estancia_id: string | null;
  paciente_id: string;
  procedimiento_planeado_texto: string | null;
  procedimiento_planeado_cie9: string | null;
  procedimiento_planeado_id: string | null;
}

const texto = (x: string | null | undefined) => (x && x.trim() ? x.trim() : null);
const unicos = (xs: readonly (string | null | undefined)[]) =>
  [...new Set(xs)].filter((x): x is string => !!x);

/**
 * Las suspendidas y canceladas (sin anular) cuyo día quirúrgico es `desde` o posterior (de
 * fábrica, desde ayer: la pantalla deja las de hoy en adelante con la hora de su lectura). Solo las
 * de Piso (con estancia): la urgencia no ocupa sala y la externa no es del censo.
 */
export async function leerSuspendidasDelPiso(
  cliente: ClienteSupabase,
  desde: string = fechaDelDia(new Date(Date.now() - 86_400_000)),
): Promise<SuspensionDelPiso[]> {
  try {
    const { data: liberadas, error } = await cliente
      .from("programaciones_quirofano")
      .select("id, fecha")
      .gte("fecha", desde)
      .in("liberada_motivo", ["suspendida", "cancelada"]);
    if (error || !liberadas?.length) return [];
    const fechaDe = new Map(
      (liberadas as { id: string; fecha: string }[]).map((p) => [p.id, p.fecha.slice(0, 10)]),
    );
    const { data: crudas } = await cliente
      .from("cirugia_suspensiones")
      .select(
        "id, cirugia_id, programacion_id, tipo, causa, detalle, que_falta, registrada_por, " +
          "registrada_en, reprogramada_en_id",
      )
      .in("programacion_id", [...fechaDe.keys()])
      .is("anulada_en", null);
    const suspensiones = ((crudas ?? []) as unknown as FilaSuspension[]).filter(
      (s) => s.tipo === "suspendida" || s.tipo === "cancelada",
    );
    if (!suspensiones.length) return [];
    const reprogramadas = unicos(suspensiones.map((s) => s.reprogramada_en_id));
    const [cx, nuevas, quienes] = await Promise.all([
      cliente
        .from("cirugias")
        .select(
          "id, estancia_id, paciente_id, procedimiento_planeado_texto, procedimiento_planeado_cie9, " +
            "procedimiento_planeado_id",
        )
        .in("id", unicos(suspensiones.map((s) => s.cirugia_id)))
        .not("estancia_id", "is", null),
      reprogramadas.length
        ? cliente
            .from("programaciones_quirofano")
            .select("id, fecha")
            .in("id", reprogramadas)
            .is("liberada_en", null)
        : null,
      cliente
        .from("personal")
        .select("id, nombre_completo")
        .in("id", unicos(suspensiones.map((s) => s.registrada_por))),
    ]);
    const cirugias = new Map(
      ((cx.data ?? []) as unknown as FilaCirugia[]).map((c) => [c.id, c] as const),
    );
    if (!cirugias.size) return [];
    const lista = [...cirugias.values()];
    const codigos = unicos(lista.map((c) => c.procedimiento_planeado_cie9));
    const catalogo = unicos(lista.map((c) => c.procedimiento_planeado_id));
    const [estancias, pacientes, cie9, procs] = await Promise.all([
      cliente
        .from("estancias")
        .select("id, cama")
        .in("id", unicos(lista.map((c) => c.estancia_id))),
      cliente
        .from("pacientes")
        .select("id, nombre_completo")
        .in("id", unicos(lista.map((c) => c.paciente_id))),
      codigos.length
        ? cliente.from("cat_cie9").select("codigo, descripcion").in("codigo", codigos)
        : null,
      catalogo.length
        ? cliente.from("cat_procedimientos").select("id, nombre").in("id", catalogo)
        : null,
    ]);
    const camaDe = new Map(
      ((estancias.data ?? []) as { id: string; cama: string | null }[]).map((e) => [e.id, e.cama]),
    );
    const nombreDe = new Map(
      ((pacientes.data ?? []) as { id: string; nombre_completo: string }[]).map((p) => [
        p.id,
        p.nombre_completo,
      ]),
    );
    const porDe = new Map(
      ((quienes.data ?? []) as { id: string; nombre_completo: string }[]).map((p) => [
        p.id,
        p.nombre_completo,
      ]),
    );
    const nuevaDe = new Map(
      ((nuevas?.data ?? []) as { id: string; fecha: string }[]).map((p) => [
        p.id,
        p.fecha.slice(0, 10),
      ]),
    );
    const cie9De = new Map(
      ((cie9?.data ?? []) as { codigo: string; descripcion: string }[]).map((x) => [
        x.codigo,
        x.descripcion,
      ]),
    );
    const procDe = new Map(
      ((procs?.data ?? []) as { id: string; nombre: string }[]).map((x) => [x.id, x.nombre]),
    );
    const out: SuspensionDelPiso[] = [];
    for (const s of suspensiones) {
      const c = cirugias.get(s.cirugia_id);
      const fecha = s.programacion_id ? fechaDe.get(s.programacion_id) : undefined;
      if (!c?.estancia_id || !fecha) continue;
      out.push({
        suspensionId: s.id,
        cirugiaId: c.id,
        estanciaId: c.estancia_id,
        tipo: s.tipo as SuspensionDelPiso["tipo"],
        fecha,
        cama: camaDe.get(c.estancia_id) ?? null,
        nombre: nombreDe.get(c.paciente_id) ?? "Paciente",
        // Como el censo: lo escrito; si no, el catálogo del servicio; si no, la CIE-9.
        procedimiento:
          texto(c.procedimiento_planeado_texto) ??
          (c.procedimiento_planeado_id ? procDe.get(c.procedimiento_planeado_id) : null) ??
          (c.procedimiento_planeado_cie9 ? cie9De.get(c.procedimiento_planeado_cie9) : null) ??
          null,
        causa: s.causa,
        detalle: texto(s.detalle),
        queFalta: texto(s.que_falta),
        por: porDe.get(s.registrada_por) ?? null,
        registradaEn: s.registrada_en,
        reprogramadaPara:
          s.tipo === "suspendida" && s.reprogramada_en_id
            ? (nuevaDe.get(s.reprogramada_en_id) ?? null)
            : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Lecturas de «Mi servicio» por bloques (1204) con el cliente que se reciba. La base ya devuelve las
 * formas de `src/lib/dominio/quirofano/mi-servicio/tipos.ts` (camelCase); aquí solo se valida lo
 * mínimo y se devuelve null (o lo vacío) si la sesión no puede leer o algo falla. Sin Next.
 */
import { inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { ocupacionDeSemana } from "@/lib/dominio/quirofano/mi-servicio/ocupacion";
import { compararPisoSugerido, conAcomodo } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { leerEstados } from "@/lib/datos/material/pedido";
import type { EstadoEnLista } from "@/lib/material/pedido";
import { leerColaPiso } from "../programacion";
import { leerPublicaciones } from "../publicacion";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ColaMs,
  DiaMesMs,
  ItemColaMs,
  LecturaMiServicio,
  OcupacionDiaMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { esFecha } from "../mesa/comun";

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

export const COLA_VACIA: ColaMs = { piso: [], externa: [], suspendidas: [] };

/** La semana (desde su lunes) de las salas propias del servicio de la sesión. */
export async function leerMiServicioSemana(
  cliente: ClienteSupabase,
  d: { lunes: string },
): Promise<LecturaMiServicio | null> {
  if (!esFecha(d?.lunes)) return null;
  const [{ data, error }, publicaciones] = await Promise.all([
    cliente.schema("app").rpc("ms_semana", { p_lunes: d.lunes }),
    leerPublicaciones(cliente, d.lunes, sumarDias(d.lunes, 6)).catch(() => null),
  ]);
  if (error || !esObjeto(data) || !Array.isArray(data.turnos) || !Array.isArray(data.salas))
    return null;
  return conMaterial(cliente, {
    ...(data as unknown as LecturaMiServicio),
    publicaciones: publicaciones?.dias ?? {},
  });
}

/** El tope de `app.estados_material`. */
const TOPE_ESTADOS = 500;

/** id (cirugía o estancia) → su material, en una sola consulta. Si falla, la pantalla sale sin él. */
async function leerMaterial(
  cliente: ClienteSupabase,
  ids: { cirugias?: string[]; estancias?: string[] },
): Promise<Map<string, EstadoEnLista>> {
  const cirugias = [...new Set(ids.cirugias)].slice(0, TOPE_ESTADOS);
  const estancias = [...new Set(ids.estancias)].slice(0, TOPE_ESTADOS - cirugias.length);
  const r = await leerEstados(cliente, { cirugias, estancias }).catch(() => null);
  if (!r?.resultado.ok) return new Map();
  return new Map(
    r.resultado.valor.map(({ cirugiaId, estanciaId, estado, opcion, nombre }) => [
      (cirugiaId ?? estanciaId)!,
      { estado, opcion, nombre },
    ]),
  );
}

/** Le pone su material a cada cirugía del servicio en la semana (también a las de la colegiada). */
async function conMaterial(
  cliente: ClienteSupabase,
  l: LecturaMiServicio,
): Promise<LecturaMiServicio> {
  const deColegiada = l.franjaColegiada ?? [];
  const { data } = deColegiada.length
    ? await cliente
        .from("programaciones_quirofano")
        .select("id, cirugia_id")
        .in(
          "id",
          deColegiada.map((c) => c.programacionId),
        )
    : { data: null };
  const cirugiaDe = new Map((data ?? []).map((p) => [p.id, p.cirugia_id]));
  const enSala = l.turnos.flatMap((t) => [
    ...t.espacios.flatMap((e) => (e.cirugia && !e.prestamo ? [e.cirugia] : [])),
    ...(t.noRealizadas ?? []),
  ]);
  const material = await leerMaterial(cliente, {
    cirugias: [
      ...[...enSala, ...(l.fueraDeTurno ?? [])].map((c) => c.cirugiaId),
      ...cirugiaDe.values(),
    ].filter((id): id is string => !!id),
  });
  if (!material.size) return l;
  const con = <T extends { cirugiaId: string }>(c: T): T => {
    const m = material.get(c.cirugiaId);
    return m ? { ...c, materialPedido: m } : c;
  };
  return {
    ...l,
    turnos: l.turnos.map((t) => ({
      ...t,
      espacios: t.espacios.map((e) => (e.cirugia ? { ...e, cirugia: con(e.cirugia) } : e)),
      noRealizadas: (t.noRealizadas ?? []).map(con),
    })),
    fueraDeTurno: (l.fueraDeTurno ?? []).map(con),
    franjaColegiada: deColegiada.map((c) => {
      const m = material.get(cirugiaDe.get(c.programacionId) ?? "");
      return m ? { ...c, materialPedido: m } : c;
    }),
  };
}

/** El mes (cualquier día del mes): conteos, libres, festivos y publicados por día. */
export async function leerMiServicioMes(
  cliente: ClienteSupabase,
  d: { mes: string },
): Promise<DiaMesMs[]> {
  if (!esFecha(d?.mes)) return [];
  const { data, error } = await cliente.schema("app").rpc("ms_mes", { p_mes: d.mes });
  return error || !Array.isArray(data) ? [] : (data as unknown as DiaMesMs[]);
}

/** Lo ocupado de cada turno en el mes (Mes del teléfono): sale de sus semanas, sin otra cuenta. */
export async function leerOcupacionMes(
  cliente: ClienteSupabase,
  d: { mes: string },
): Promise<OcupacionDiaMs[] | null> {
  if (!esFecha(d?.mes)) return null;
  const mes = inicioDeMes(d.mes).slice(0, 7);
  const lunes: string[] = [];
  for (let l = lunesDe(inicioDeMes(d.mes)); l.slice(0, 7) <= mes; l = sumarDias(l, 7))
    lunes.push(l);
  const semanas = await Promise.all(
    lunes.map((l) => cliente.schema("app").rpc("ms_semana", { p_lunes: l })),
  );
  if (semanas.some((s) => s.error || !esObjeto(s.data) || !Array.isArray(s.data.turnos)))
    return null;
  return semanas
    .flatMap((s) => ocupacionDeSemana(s.data as unknown as LecturaMiServicio))
    .filter((x) => x.fecha.slice(0, 7) === mes);
}

/** La cola «Por programar»: Piso, Consulta externa y Suspendidas, en su orden de siempre. */
export async function leerColaMiServicio(cliente: ClienteSupabase): Promise<ColaMs> {
  // El reloj de cadera y la causa de la suspensión vienen de las colas de siempre.
  const [{ data, error }, piso, suspendidas] = await Promise.all([
    cliente.schema("app").rpc("ms_cola"),
    leerColaPiso(cliente).catch(() => []),
    leerSuspensiones(cliente),
  ]);
  if (error || !esObjeto(data)) return COLA_VACIA;
  const lista = (k: keyof ColaMs) =>
    Array.isArray(data[k]) ? (data[k] as unknown as ColaMs[typeof k]) : [];
  const ids = (l: ItemColaMs[], tipo: string) =>
    l.filter((i) => i.ref.tipo === tipo).map((i) => i.ref.id);
  const todos = [...lista("piso"), ...lista("externa"), ...lista("suspendidas")];
  const [diagnosticos, material] = await Promise.all([
    leerDiagnosticos(cliente, ids(todos, "estancia"), ids(todos, "cirugia")),
    leerMaterial(cliente, { estancias: ids(todos, "estancia"), cirugias: ids(todos, "cirugia") }),
  ]);
  const conDx = (i: ItemColaMs): ItemColaMs => ({
    ...i,
    diagnostico: diagnosticos.get(i.ref.id) ?? null,
    materialPedido: material.get(i.ref.id),
  });
  const reloj = new Map(piso.map((p) => [p.estancia_id, p.reloj?.horas ?? null]));
  return {
    piso: conAcomodo(
      lista("piso")
        .map((i) => ({ ...conDx(i), relojHoras: reloj.get(i.ref.id) ?? null }))
        .sort(compararPisoSugerido),
    ),
    externa: conAcomodo(lista("externa").map(conDx)),
    suspendidas: lista("suspendidas").map((i) => ({
      ...conDx(i),
      suspension: suspendidas.get(i.ref.id) ?? null,
    })),
  };
}

/** El complemento del diagnóstico tal como se escribió (las colas de antes ponen el del catálogo). */
async function leerDiagnosticos(
  cliente: ClienteSupabase,
  estancias: string[],
  cirugias: string[],
): Promise<Map<string, string>> {
  const leer = async (tabla: "estancias" | "cirugias", ids: string[]) => {
    if (!ids.length) return [];
    const { data } = await cliente.from(tabla).select("id, diagnostico_texto").in("id", ids);
    return data ?? [];
  };
  const filas = await Promise.all([leer("estancias", estancias), leer("cirugias", cirugias)]);
  const out = new Map<string, string>();
  for (const f of filas.flat()) {
    const texto = f.diagnostico_texto?.trim();
    if (texto) out.set(f.id, texto);
  }
  return out;
}

type Suspension = NonNullable<ItemColaMs["suspension"]>;

async function leerSuspensiones(cliente: ClienteSupabase): Promise<Map<string, Suspension>> {
  const out = new Map<string, Suspension>();
  const { data } = await cliente.schema("app").rpc("cola_suspendidas");
  for (const x of Array.isArray(data) ? data : []) {
    if (!esObjeto(x) || !esObjeto(x.suspension) || typeof x.cirugia_id !== "string") continue;
    const s = x.suspension;
    out.set(x.cirugia_id, {
      fecha: String(s.fecha ?? ""),
      causa: String(s.causa_texto ?? ""),
      falta: typeof s.que_falta === "string" && s.que_falta.trim() ? s.que_falta.trim() : null,
    });
  }
  return out;
}

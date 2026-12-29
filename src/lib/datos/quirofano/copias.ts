/**
 * Las copias fijas de la programación (1470): la de cada día de Mi servicio (23:59 de la noche anterior)
 * y la de cada colegiada (23:59 de su último día). Aquí solo se leen: la de Mi servicio con la RLS del
 * servicio y la de la colegiada con `app.colegiada_guardada`, que pone los nombres según quién mira.
 * Guardan lo mismo que devuelven las lecturas de la pantalla y se arman con sus mismas reglas.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { AlergiasDeLaBase, AlergiasQx } from "@/lib/dominio/quirofano/alergias";
import { alergiasDe } from "@/lib/dominio/quirofano/alergias";
import { vecinasDe, type CopiaDeColegiada, type CopiaDeDia } from "@/lib/dominio/quirofano/copias";
import { esFecha } from "@/lib/dominio/quirofano/dia";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import type { LecturaMiServicio } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { estadoDe, type EstadoEnLista } from "@/lib/material/pedido";
import type { AlergiasPorProgramacion } from "./alergias";
import { esId } from "./mesa/comun";
import { ponerAlergiasMesa } from "./mesa/lecturas";
import { conLoDeSuPaciente, ponerMaterial } from "./mi-servicio/lecturas";

/** La base contestó con un error: la pantalla dice que no se pudo leer (no que no hay copia). */
class NoSeLeyo extends Error {}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

const COLUMNAS_DIA = "id, fecha, zona_horaria, programado_para, tomado_en, cirugias";
const COLUMNAS_COLEGIADA =
  "id, ciclo_id, desde, hasta, zona_horaria, programado_para, tomado_en, cirugias";

interface FilaToma {
  id: string;
  zona_horaria: string;
  programado_para: string;
  tomado_en: string;
  cirugias: number;
}

const toma = (f: FilaToma) => ({
  id: f.id,
  zonaHoraria: f.zona_horaria,
  programadoPara: f.programado_para,
  tomadoEn: f.tomado_en,
  cirugias: f.cirugias,
});
const deDia = (f: FilaToma & { fecha: string }): CopiaDeDia => ({ ...toma(f), fecha: f.fecha });
const deColegiada = (
  f: FilaToma & { ciclo_id: string; desde: string; hasta: string },
): CopiaDeColegiada => ({ ...toma(f), cicloId: f.ciclo_id, desde: f.desde, hasta: f.hasta });

/** Lo que devuelve la API en una sola respuesta. */
const PAGINA = 1000;

/** Las copias de Mi servicio, de la más nueva a la más vieja, sin su contenido. */
export async function leerCopiasDeDias(cliente: ClienteSupabase): Promise<CopiaDeDia[]> {
  const todas: CopiaDeDia[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await cliente
      .from("programaciones_guardadas")
      .select(COLUMNAS_DIA)
      .order("fecha", { ascending: false })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new NoSeLeyo(error.message);
    todas.push(...data.map(deDia));
    if (data.length < PAGINA) return todas;
  }
}

/** Las copias de las colegiadas del hospital, de la más nueva a la más vieja. */
export async function leerCopiasDeColegiadas(
  cliente: ClienteSupabase,
): Promise<CopiaDeColegiada[]> {
  const { data, error } = await cliente
    .from("colegiadas_guardadas")
    .select(COLUMNAS_COLEGIADA)
    .order("desde", { ascending: false });
  if (error) throw new NoSeLeyo(error.message);
  return data.map(deColegiada);
}

/** Las alergias como estaban al guardar. Sin la suya, «no se pudieron leer»: nunca «no tiene». */
export function alergiasGuardadas(v: unknown): AlergiasPorProgramacion {
  const de = esObjeto(v) ? v : {};
  return (id): AlergiasQx => {
    const a = de[id];
    if (!esObjeto(a)) return "no_leido";
    return alergiasDe({
      paciente: a.paciente as AlergiasDeLaBase["paciente"],
      operadaEn: typeof a.operadaEn === "string" ? a.operadaEn : null,
    });
  };
}

function materialGuardado(v: unknown): Map<string, EstadoEnLista> {
  return new Map(
    (Array.isArray(v) ? v : []).filter(esObjeto).map((m) => [
      String(m.cirugia_id),
      {
        estado: estadoDe(m.estado),
        opcion: typeof m.opcion === "number" ? m.opcion : null,
        nombre: typeof m.nombre === "string" && m.nombre ? m.nombre : null,
      },
    ]),
  );
}

/** Del contenido guardado (forma 1) a la lectura de ese momento, en solo lectura. */
export function armarDiaGuardado(contenido: unknown): LecturaMiServicio | null {
  if (!esObjeto(contenido) || !esObjeto(contenido.lectura)) return null;
  const l = contenido.lectura as unknown as LecturaMiServicio;
  if (!Array.isArray(l.turnos) || !Array.isArray(l.salas)) return null;
  const cirugiaDe = new Map(
    Object.entries(esObjeto(contenido.cirugiaDe) ? contenido.cirugiaDe : {}).map(([k, c]) => [
      k,
      typeof c === "string" ? c : null,
    ]),
  );
  return {
    ...conLoDeSuPaciente(
      ponerMaterial(l, materialGuardado(contenido.material), cirugiaDe),
      alergiasGuardadas(contenido.alergias),
    ),
    // Nada de la copia «ya pasó» ni se puede mover.
    hoy: l.dias[0],
    puedeProgramar: false,
    publicaciones: {},
  };
}

export interface DiaGuardado {
  copia: CopiaDeDia;
  lectura: LecturaMiServicio;
}

/** La copia de un día; null si ese día no tiene. */
export async function leerDiaGuardado(
  cliente: ClienteSupabase,
  fecha: string,
): Promise<DiaGuardado | null> {
  if (!esFecha(fecha)) return null;
  const { data, error } = await cliente
    .from("programaciones_guardadas")
    .select(`${COLUMNAS_DIA}, contenido`)
    .eq("fecha", fecha)
    .maybeSingle();
  if (error) throw new NoSeLeyo(error.message);
  if (!data) return null;
  const lectura = armarDiaGuardado(data.contenido);
  if (!lectura) throw new NoSeLeyo("Copia sin contenido");
  return { copia: deDia(data), lectura };
}

/** Los días con copia más cercanos a esa fecha, antes y después. */
export async function leerVecinasDelDia(
  cliente: ClienteSupabase,
  fecha: string,
): Promise<{ anterior: string | null; siguiente: string | null }> {
  const dias = () => cliente.from("programaciones_guardadas").select("fecha").limit(1);
  const [antes, despues] = await Promise.all([
    dias().lt("fecha", fecha).order("fecha", { ascending: false }),
    dias().gt("fecha", fecha).order("fecha"),
  ]);
  const error = antes.error ?? despues.error;
  if (error) throw new NoSeLeyo(error.message);
  return {
    anterior: antes.data?.[0]?.fecha ?? null,
    siguiente: despues.data?.[0]?.fecha ?? null,
  };
}

export interface ColegiadaGuardada {
  copia: CopiaDeColegiada;
  lectura: LecturaMesa;
}

/** La copia de una colegiada como la puede ver quien mira; null si no hay o no es de su hospital. */
export async function leerColegiadaGuardada(
  cliente: ClienteSupabase,
  cicloId: string,
): Promise<ColegiadaGuardada | null> {
  if (!esId(cicloId)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("colegiada_guardada", { p_ciclo: cicloId });
  if (error) throw new NoSeLeyo(error.message);
  if (data === null) return null;
  if (!esObjeto(data) || !esObjeto(data.copia) || !esObjeto(data.lectura))
    throw new NoSeLeyo("Copia sin contenido");
  return {
    copia: deColegiada(data.copia as unknown as Parameters<typeof deColegiada>[0]),
    lectura: ponerAlergiasMesa(
      data.lectura as unknown as LecturaMesa,
      alergiasGuardadas(data.alergias),
    ),
  };
}

/** Deja la consulta en la bitácora de lecturas. Nunca falla: si no se registra, la consulta sigue. */
export function registrarConsultaDeCopia(
  cliente: ClienteSupabase,
  tipo: "programacion_guardada" | "colegiada_guardada",
  id: string,
): PromiseLike<void> {
  const nada = () => undefined;
  return cliente
    .schema("app")
    .rpc("registrar_lectura", { objeto_tipo: tipo, objeto_id: id, accion: "ver" })
    .then(nada, nada);
}

/** Abrir la copia de un día: ella, sus vecinas y la consulta en la bitácora. null: ese día no tiene. */
export async function abrirDiaGuardado(cliente: ClienteSupabase, fecha: string) {
  const [dia, vecinas] = await Promise.all([
    leerDiaGuardado(cliente, fecha),
    leerVecinasDelDia(cliente, fecha),
  ]);
  if (!dia) return null;
  await registrarConsultaDeCopia(cliente, "programacion_guardada", dia.copia.id);
  return { ...dia, vecinas };
}

/** Lo mismo con la de una colegiada. */
export async function abrirColegiadaGuardada(cliente: ClienteSupabase, cicloId: string) {
  const [colegiada, copias] = await Promise.all([
    leerColegiadaGuardada(cliente, cicloId),
    leerCopiasDeColegiadas(cliente),
  ]);
  if (!colegiada) return null;
  await registrarConsultaDeCopia(cliente, "colegiada_guardada", colegiada.copia.id);
  return { ...colegiada, vecinas: vecinasDe(copias, colegiada.copia.id) };
}

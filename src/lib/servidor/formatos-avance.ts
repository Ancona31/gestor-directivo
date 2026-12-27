/**
 * Con qué abre una hoja de «Formatos» y de qué pendiente es (Ángel, 26 dic: imprimir desde ahí avanza el
 * pendiente que cumple; si hay duda, se pregunta). La decisión es toda de aquí: los pendientes se buscan
 * en la base con la sesión de quien llama (la RLS limita al servicio) y la pantalla solo la enseña.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerAsignaciones, leerHilos, leerSolicitudesYHojas } from "@/lib/datos/censo/lectura";
import { formatoDelPrimerTiempo } from "@/lib/dominio/censo";
import {
  AVISO_HOJA_QUIRURGICA,
  AVISO_VALE_DE_MATERIAL,
  camposFijos,
  contenidoInicial,
  ErrorContenido,
  esFormato,
  esFormatoRetirado,
  normalizarContenido,
  pendienteAdmiteFormato,
  seEmite,
  type CatalogosFormato,
  type Contenido,
  type DatosFormato,
  type Formato,
} from "@/lib/dominio/formatos";
import {
  porPedirConHoja,
  queAvanza,
  type Avance,
  type PendientePorPedir,
} from "@/lib/dominio/formatos-pendiente";
import {
  comoPendienteDeFormato,
  ErrorFormato,
  leerCatalogos,
  leerDatosFormato,
  leerPendienteDeFormato,
  uuid,
} from "./formatos";

export interface Preparado {
  formato: Formato;
  contenido: Contenido;
  catalogos: Pick<CatalogosFormato, "laboratorio">;
  /** Lo que Argus ya sabe, para el encabezado de la hoja de captura. */
  paciente: { nombre: string; cama: string | null; edad: number | null; diagnostico: string };
  /** Hay cirugía en curso (consentimiento, hoja quirúrgica, vale). */
  conCirugia: boolean;
  /** Desde «Formatos»: el pendiente que avanza la hoja tal como abre (`pendienteDeLaHoja`). */
  avance: Avance;
  /**
   * Lo que la hoja toma fijo del paciente y no se edita (`camposFijos`, 1137): el diagnóstico y,
   * con cirugía, el procedimiento proyectado. El servidor lo vuelve a poner al dibujar y al emitir.
   */
  fijos: { diagnostico?: string; procedimiento?: string };
}

/** El paciente y la hoja que se piden, comprobados. */
function hojaPedida(estanciaId: unknown, formato: unknown): [string, Formato] {
  const estancia = uuid(estanciaId);
  if (!estancia || !esFormato(formato)) throw new ErrorFormato(400, "No se entendió qué imprimir.");
  // La hoja quirúrgica de Piso se retiró (Q3A): la única es la de Quirófano.
  if (esFormatoRetirado(formato)) throw new ErrorFormato(409, AVISO_HOJA_QUIRURGICA);
  if (!seEmite(formato)) throw new ErrorFormato(409, AVISO_VALE_DE_MATERIAL);
  return [estancia, formato];
}

interface Candidatos {
  datos: DatosFormato;
  catalogos: CatalogosFormato;
  porPedir: PendientePorPedir[];
  /** Lo que implica cada uno, por su id (`contenidoInicial`). */
  implica: Record<string, Contenido>;
}

/** Los pendientes del paciente en «Falta pedir» que podrían ser de esa hoja, con lo que implica cada uno. */
async function leerCandidatos(
  cliente: ClienteSupabase,
  estanciaId: string,
  formato: Formato,
  omitir: unknown,
): Promise<Candidatos> {
  const abiertos = cliente
    .from("pendientes")
    .select("id, tipo, descripcion, datos, creado_en, nacio_en, creado_por")
    .eq("estancia_id", estanciaId)
    .eq("estado", "abierto")
    .order("creado_en")
    .order("id");
  const [datos, catalogos, { data, error }, { solicitudes }, hilos, asignaciones] =
    await Promise.all([
      leerDatosFormato(cliente, estanciaId),
      leerCatalogos(cliente),
      abiertos,
      leerSolicitudesYHojas(cliente),
      leerHilos(cliente),
      leerAsignaciones(cliente),
    ]);
  const noSeLeyo = "No se pudieron leer los pendientes. Vuelve a intentarlo.";
  if (error) throw new ErrorFormato(500, noSeLeyo);
  const fuera = new Set(Array.isArray(omitir) ? omitir : []);
  const filas = (data ?? []).filter(
    (x) =>
      !fuera.has(x.id) &&
      formatoDelPrimerTiempo(x) === formato &&
      pendienteAdmiteFormato(x.tipo, formato),
  );
  const ids = [...new Set(filas.flatMap((x) => x.creado_por ?? []))];
  const nombres = new Map<string, string>();
  if (ids.length) {
    const r = await cliente.from("personal").select("id, nombre_completo").in("id", ids);
    if (r.error) throw new ErrorFormato(500, noSeLeyo);
    for (const p of r.data) nombres.set(p.id, p.nombre_completo);
  }
  const porPedir = porPedirConHoja(
    filas.map((x) => ({
      ...x,
      datos: (x.datos ?? {}) as Record<string, unknown>,
      creado_por: x.creado_por
        ? { id: x.creado_por, nombre: nombres.get(x.creado_por) ?? null }
        : null,
      asignacion: asignaciones.get(x.id),
      solicitud: solicitudes.get(x.id),
      hilo: hilos.nodos.get(x.id),
    })),
  );
  const vivos = new Set(porPedir.map((x) => x.id));
  const implica: Record<string, Contenido> = {};
  for (const x of filas) {
    if (!vivos.has(x.id)) continue;
    const p = await comoPendienteDeFormato(x, formato, () => hilos.nodos.get(x.id));
    implica[x.id] = contenidoInicial(formato, datos, catalogos, p);
  }
  return { datos, catalogos, porPedir, implica };
}

/** Lo marcado, limpio. A medio llenar todavía no se puede emitir, pero sí se dice de cuál podría ser. */
function marcado(formato: Formato, contenido: unknown): Contenido {
  try {
    return normalizarContenido(formato, contenido);
  } catch (e) {
    if (e instanceof ErrorContenido) return {} as Contenido;
    throw e;
  }
}

/**
 * De qué pendiente es una hoja de «Formatos» con ese contenido: avanza uno, hay que preguntar de cuál, o
 * de ninguno (null). `omitir`: los que quien llama acaba de dar por hechos y aún se están guardando.
 */
export async function pendienteDeLaHoja(
  cliente: ClienteSupabase,
  estanciaId: unknown,
  formato: unknown,
  contenido: unknown,
  omitir: unknown = [],
): Promise<Avance> {
  const [estancia, f] = hojaPedida(estanciaId, formato);
  const { porPedir, implica } = await leerCandidatos(cliente, estancia, f, omitir);
  return queAvanza(f, marcado(f, contenido), porPedir, implica);
}

/**
 * Lo que la hoja de captura trae marcado de entrada: según el pendiente que la originó, el catálogo del
 * servicio y lo que ya está en la ficha. `desdeFormatos`: sin pendiente que la origine, abre con lo del
 * único por pedir, si es uno, y dice de cuál es (`avance`).
 */
export async function prepararFormato(
  cliente: ClienteSupabase,
  estanciaId: unknown,
  formato: unknown,
  origen: { pendienteId?: unknown; desdeFormatos?: boolean; omitir?: unknown } = {},
): Promise<Preparado> {
  const [estancia, f] = hojaPedida(estanciaId, formato);
  const pendienteId = uuid(origen.pendienteId);
  const candidatos = origen.desdeFormatos
    ? await leerCandidatos(cliente, estancia, f, origen.omitir)
    : null;
  const [datos, catalogos, pendiente] = await Promise.all([
    candidatos?.datos ?? leerDatosFormato(cliente, estancia),
    candidatos?.catalogos ?? leerCatalogos(cliente),
    pendienteId ? leerPendienteDeFormato(cliente, estancia, pendienteId, f) : null,
  ]);
  // Con un solo pendiente por pedir, abre con lo suyo: es a lo que se viene.
  const solo =
    candidatos?.porPedir.length === 1 ? candidatos.implica[candidatos.porPedir[0].id] : null;
  const contenido: Contenido = solo ?? contenidoInicial(f, datos, catalogos, pendiente);
  return {
    formato: f,
    contenido,
    catalogos: { laboratorio: catalogos.laboratorio },
    paciente: {
      nombre: datos.paciente.nombre,
      cama: datos.estancia.cama,
      edad: datos.paciente.edad,
      diagnostico: datos.estancia.diagnosticoTexto ?? "",
    },
    conCirugia: Boolean(datos.cirugia),
    avance: candidatos
      ? queAvanza(f, marcado(f, contenido), candidatos.porPedir, candidatos.implica)
      : null,
    fijos: camposFijos(f, datos),
  };
}

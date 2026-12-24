/**
 * Las pantallas de Quirófano oyen también a Piso (enseñan cama, protocolo, material, valoraciones y
 * egreso de sus pacientes), pero no se releen por un paciente que ahí no sale. El aviso solo dice qué
 * internamiento cambió, así que se decide por el paciente:
 *
 *  - Está en lo que se ve (su internamiento, una cirugía o una programación suya): se relee.
 *  - No está: se le pregunta a la base si ahora podría salir (`PacienteEnQuirofano`). Si sí, se relee.
 *  - Sin paciente, sin respuesta o con la pestaña oculta: se relee (o se anota), como siempre.
 *
 * Lo descartado se recuerda un momento: si una lectura que venía en camino lo pinta después, se relee.
 * Si la pantalla cambia lo que enseña sin volver a cargar la página (otra semana), lo dice con
 * `mostrarAhora`: desde ahí manda eso y no la carga con que se abrió.
 * Lo puro: sin DOM ni React.
 */
import { crearRafaga } from "./rafaga";

/** Lo que la base sabe de un internamiento para las pantallas de Quirófano. */
export interface PacienteEnQuirofano {
  estancia: string;
  /** Espera cirugía o la tiene sin cerrar: puede salir en la cola, la agenda o los pendientes. */
  puedeSalir: boolean;
  /** Sus cirugías y programaciones: con esos ids sale en la agenda y en las listas. */
  ids: string[];
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const RECUERDO_MS = 15_000;

/** Todos los ids de lo que la pantalla enseña, estén donde estén. */
export function idsDe(carga: unknown): ReadonlySet<string> {
  return new Set((JSON.stringify(carga ?? null).match(UUID) ?? []).map((x) => x.toLowerCase()));
}

const esPromesa = (v: unknown): v is PromiseLike<unknown> =>
  typeof (v as { then?: unknown } | null)?.then === "function";

/**
 * Una carga puede traer partes que llegan detrás («Todas las cirugías» de la mesa). `alSaber` recibe
 * los ids: null mientras falte alguna (no se sabe qué se ve) y todos cuando llegan. Devuelve cómo
 * dejar de esperarlas.
 */
export function seguirIds(
  carga: object,
  alSaber: (ids: (() => ReadonlySet<string>) | null) => void,
): () => void {
  const partes = Object.values(carga);
  const tarde = partes.filter(esPromesa);
  const ya = partes.filter((v) => !esPromesa(v));
  let vigente = true;
  // Los ids se sacan una vez, y solo si llega un aviso.
  const saber = (todo: unknown[]) => {
    let ids: ReadonlySet<string> | null = null;
    alSaber(() => (ids ??= idsDe(todo)));
  };
  if (!tarde.length) saber(ya);
  else {
    alSaber(null);
    void Promise.allSettled(tarde.map((p) => Promise.resolve(p))).then((r) => {
      if (vigente) saber([ya, r.map((x) => (x.status === "fulfilled" ? x.value : null))]);
    });
  }
  return () => {
    vigente = false;
  };
}

/** Lo que una pantalla enseña ahora mismo. */
export interface EnPantallaAhora {
  /** null: aún no se sabe qué pacientes hay (se está leyendo otra semana): todo aviso relee. */
  carga: unknown;
  /** Un paciente que no se ve ni puede salir cambió (su internamiento, cirugías y programaciones). */
  alDescartar?: (ids: string[]) => void;
}
let ahora: (EnPantallaAhora & { ids: ReadonlySet<string> | null }) | null = null;
const alCambiar = new Set<() => void>();

/** La pantalla cambió lo que enseña. Devuelve cómo dejar de decirlo (al irse o al cambiar otra vez). */
export function mostrarAhora(v: EnPantallaAhora): () => void {
  const esta = { ...v, ids: null };
  ahora = esta;
  alCambiar.forEach((f) => f());
  return () => {
    if (ahora === esta) ahora = null;
  };
}
/** Sus ids se sacan una vez, y solo si llega un aviso. */
const idsDeAhora = () => {
  if (!ahora || ahora.carga === null) return null;
  return (ahora.ids ??= idsDe(ahora.carga));
};

export interface FiltroQuirofano {
  aviso: (estancia: string | null, propio: boolean) => void;
  /** La pantalla se pintó de nuevo. */
  pintado: () => void;
  cancelar: () => void;
}

export function crearFiltroQuirofano(o: {
  /**
   * Los ids de la carga con que se abrió; null si aún no se sabe (entonces todo aviso importa). Vale
   * mientras la pantalla no diga otra cosa (`mostrarAhora`).
   */
  enPantalla: () => ReadonlySet<string> | null;
  visible: () => boolean;
  preguntar: (estancias: string[]) => Promise<PacienteEnQuirofano[] | null>;
  /** El aviso sí importa aquí. */
  pasar: (estancia: string | null, propio: boolean) => void;
}): FiltroQuirofano {
  let cancelado = false;
  /** Por preguntar → si todos sus avisos son de quien mira. */
  const dudas = new Map<string, boolean>();
  const descartadas = new Map<string, { ids: string[]; propio: boolean; hasta: number }>();
  const enPantalla = () => (ahora ? idsDeAhora() : o.enPantalla());
  const seVe = (ids: string[]) => {
    const vista = enPantalla();
    return vista === null || ids.some((x) => vista.has(x.toLowerCase()));
  };

  const preguntar = async () => {
    const lote = [...dudas];
    dudas.clear();
    const r = await o.preguntar(lote.map(([e]) => e)).catch(() => null);
    if (cancelado) return;
    for (const [estancia, propio] of lote) {
      const p = r?.find((x) => x.estancia === estancia);
      const ids = [estancia, ...(p?.ids ?? [])];
      if (!p || p.puedeSalir || seVe(ids)) o.pasar(estancia, propio);
      else {
        descartadas.set(estancia, { ids, propio, hasta: Date.now() + RECUERDO_MS });
        ahora?.alDescartar?.(ids);
      }
    }
  };
  const rafaga = crearRafaga(() => void preguntar(), 200, 600);

  const pintado = () => {
    if (enPantalla() === null) return;
    for (const [estancia, d] of descartadas) {
      const vigente = Date.now() < d.hasta;
      if (vigente && !seVe(d.ids)) continue;
      descartadas.delete(estancia);
      if (vigente) o.pasar(estancia, d.propio);
    }
  };
  alCambiar.add(pintado);

  return {
    aviso(estancia, propio) {
      if (estancia === null || !o.visible() || seVe([estancia])) return o.pasar(estancia, propio);
      dudas.set(estancia, propio && (dudas.get(estancia) ?? true));
      rafaga.avisar();
    },
    pintado,
    cancelar() {
      cancelado = true;
      alCambiar.delete(pintado);
      rafaga.cancelar();
      dudas.clear();
      descartadas.clear();
    },
  };
}

/**
 * Los «No se pudo» que van en camino o no se guardaron, fuera de la pantalla donde se dijeron (como
 * cola-de-subidas.ts):
 *
 *  · Lo que cierra un pendiente espera al «No se pudo» de ESE pendiente (`esperar`). Al salir de la
 *    pantalla, Next ya no los manda en fila: el cierre se adelantaba y la base rechazaba el motivo.
 *  · Si no se guardó, queda en la lista con su motivo, para decirlo en cualquier pantalla.
 *  · Si la sesión se cierra o cambia la persona, todo se suelta: ni se enseña ni se manda a nombre de quien sigue.
 *
 * Todo vive en memoria: nada del paciente se guarda en el navegador.
 */

/** Lo más que un cierre espera a su «No se pudo»: después sigue su camino. */
export const ESPERA_MAXIMA_MS = 20_000;

/** Termina siempre: cuando termina `p`, bien o mal, o al llegar al tope. */
export async function conTope(p: Promise<unknown>): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    p.catch((e: unknown) => console.error(e)),
    new Promise((r) => (reloj = setTimeout(r, ESPERA_MAXIMA_MS))),
  ]);
  clearTimeout(reloj);
}

/** Lo que contestó el servidor. `abiertos`: los que siguen aceptándolo (undefined o null: no se sabe). */
export type RespuestaNoSePudo =
  | { ok: true }
  | {
      ok: false;
      error: string;
      sesionVencida?: boolean;
      abiertos?: readonly string[] | null;
    };

export interface NoSePudoDicho {
  /** El mismo para el mismo pendiente (o los mismos): decirlo otra vez reemplaza al anterior. */
  id: string;
  pendientes: readonly string[];
  /** De qué paciente y tipo es cada uno: lo que cierra por tipo o al egresar no trae su id. */
  cuales?: readonly { id: string; estanciaId: string; tipo: string }[];
  /** «la 301», o el nombre de quien no tiene cama. */
  de: string;
  motivo: string;
  /**
   * Manda lo mismo cada vez. `clave`: la de idempotencia, igual al reintentar. `otraVez`: pudo haberse
   * guardado ya. null: no llegó la respuesta.
   */
  mandar: (con: {
    pendientes: readonly string[];
    otraVez: boolean;
    clave: string;
  }) => Promise<RespuestaNoSePudo | null>;
}

export interface NoSePudoFallido extends NoSePudoDicho {
  /** Los que siguen abiertos. Ninguno: ya no se puede reintentar. */
  abiertos: readonly string[];
  /** Por qué no lo aceptó la base, si sigue abierto. */
  razon: string | null;
  clave: string;
  enviando: boolean;
}

/** A cuáles se espera: ese pendiente, o los de ese paciente (de esos tipos; sin tipos, todos). `todos`: los de quien mira. */
export type AQuien = string | { estanciaId: string; tipos?: readonly string[] };

/** Cómo terminó, para la hoja donde se dijo. */
export type ComoTermino = "guardado" | "otra-persona" | NoSePudoFallido;

export function crearColaDeNoSePudo({
  alHaberPendientes = () => {},
}: { alHaberPendientes?: (hay: boolean) => void } = {}) {
  const enCamino = new Map<string, Set<Promise<unknown>>>();
  /** De qué paciente y tipo es lo que va en camino. */
  const cuales = new Map<string, { estanciaId: string; tipo: string }>();
  const hojas = new Set<string>();
  let fallidos: readonly NoSePudoFallido[] = [];
  let aLaVista: readonly NoSePudoFallido[] = [];
  /** Cambia con la persona. */
  let persona = 0;
  let habia = false;
  const oyen = new Set<() => void>();

  function cambio(lista = fallidos) {
    fallidos = lista;
    aLaVista = lista.filter((x) => !hojas.has(x.id));
    const hay = enCamino.size > 0 || fallidos.some((x) => x.abiertos.length > 0);
    if (hay !== habia) {
      habia = hay;
      alHaberPendientes(hay);
    }
    for (const f of oyen) f();
  }
  const sin = (id: string) => fallidos.filter((x) => x.id !== id);

  function anotar(ids: readonly string[], p: Promise<unknown>, dicho: NoSePudoDicho) {
    for (const x of dicho.cuales ?? []) if (ids.includes(x.id)) cuales.set(x.id, x);
    for (const id of ids) enCamino.set(id, (enCamino.get(id) ?? new Set()).add(p));
  }
  function soltar(ids: readonly string[], p: Promise<unknown>) {
    for (const id of ids) {
      const suyos = enCamino.get(id);
      suyos?.delete(p);
      if (suyos?.size === 0) {
        enCamino.delete(id);
        cuales.delete(id);
      }
    }
  }
  function esDe(id: string, a: AQuien): boolean {
    if (typeof a === "string") return a === "todos" || id === a;
    const x = cuales.get(id);
    return x?.estanciaId === a.estanciaId && (a.tipos?.includes(x.tipo) ?? true);
  }

  const sinSaber = (r: RespuestaNoSePudo | null) =>
    !r || (!r.ok && !r.sesionVencida && r.abiertos == null);

  async function enviar(
    dicho: NoSePudoDicho,
    pendientes: readonly string[],
    otraVez: boolean,
    clave: string,
  ): Promise<ComoTermino> {
    const suya = persona;
    const mandar = async (repite: boolean) => {
      try {
        return await dicho.mandar({ pendientes, otraVez: repite, clave });
      } catch (e) {
        console.error(e);
        return null;
      }
    };
    const trabajo = (async () => {
      const r = await mandar(otraVez);
      // Sin respuesta no se sabe si entró: se pregunta una vez más antes de decir que no.
      return sinSaber(r) && suya === persona ? mandar(true) : r;
    })();
    anotar(pendientes, trabajo, dicho);
    cambio();
    const r = await trabajo;
    if (suya !== persona) return "otra-persona";
    soltar(pendientes, trabajo);
    if (r?.ok) {
      cambio(sin(dicho.id));
      return "guardado";
    }
    const quedan = r?.abiertos;
    const fallido: NoSePudoFallido = {
      ...dicho,
      abiertos: quedan ? pendientes.filter((x) => quedan.includes(x)) : pendientes,
      razon: r && quedan?.length === pendientes.length ? r.error : null,
      clave,
      enviando: false,
    };
    const antes = fallidos.some((x) => x.id === dicho.id);
    cambio(antes ? fallidos.map((x) => (x.id === dicho.id ? fallido : x)) : [...fallidos, fallido]);
    return fallido;
  }

  return {
    decir(dicho: NoSePudoDicho): Promise<ComoTermino> {
      const antes = fallidos.find((x) => x.id === dicho.id);
      if (antes) cambio(sin(dicho.id));
      const clave = antes?.motivo === dicho.motivo ? antes.clave : crypto.randomUUID();
      return enviar(dicho, dicho.pendientes, Boolean(antes), clave);
    },
    reintentar(id: string): void {
      const x = fallidos.find((f) => f.id === id);
      if (!x || x.enviando || x.abiertos.length === 0) return;
      cambio(fallidos.map((f) => (f.id === id ? { ...f, enviando: true } : f)));
      void enviar(x, x.abiertos, true, x.clave);
    },
    descartar(id: string): void {
      cambio(sin(id));
    },
    hayEnCamino: () => enCamino.size > 0,
    /** Espera a que termine lo que va en camino de esos, y de ninguno más. false: cambió la persona, ya no se manda. */
    async esperar(...aQuienes: readonly AQuien[]): Promise<boolean> {
      const suyos = [...enCamino].flatMap(([id, ps]) =>
        aQuienes.some((a) => esDe(id, a)) ? [...ps] : [],
      );
      if (suyos.length === 0) return true;
      const suya = persona;
      await conTope(Promise.all(suyos));
      return suya === persona;
    },
    /** Se cerró desde aquí: su aviso sigue, ya sin «Reintentar». */
    seCerro(pendienteId: string): void {
      if (!fallidos.some((x) => x.abiertos.includes(pendienteId))) return;
      cambio(
        fallidos.map((x) =>
          x.abiertos.includes(pendienteId)
            ? { ...x, abiertos: x.abiertos.filter((y) => y !== pendienteId), razon: null }
            : x,
        ),
      );
    },
    /** Su hoja está abierta y ahí se dice; al cerrarla, sale el aviso. */
    enHoja(id: string): () => void {
      hojas.add(id);
      cambio();
      return () => {
        hojas.delete(id);
        cambio();
      };
    },
    hojaAbierta: (id: string) => hojas.has(id),
    /** Se cerró la sesión o cambió la persona. true: algo se quedó sin guardar. */
    soltarTodo(): boolean {
      persona += 1;
      const quedo = enCamino.size > 0 || fallidos.some((x) => x.abiertos.length > 0);
      enCamino.clear();
      cuales.clear();
      cambio([]);
      return quedo;
    },
    fallidos: () => aLaVista,
    alCambiar(f: () => void): () => void {
      oyen.add(f);
      return () => oyen.delete(f);
    },
  };
}

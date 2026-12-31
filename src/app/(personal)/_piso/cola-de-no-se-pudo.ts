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

/** Cómo terminó, para la hoja donde se dijo. */
export type ComoTermino = "guardado" | "otra-persona" | NoSePudoFallido;

export function crearColaDeNoSePudo({
  alHaberPendientes = () => {},
}: { alHaberPendientes?: (hay: boolean) => void } = {}) {
  const enCamino = new Map<string, Set<Promise<unknown>>>();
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

  function anotar(ids: readonly string[], p: Promise<unknown>) {
    for (const id of ids) enCamino.set(id, (enCamino.get(id) ?? new Set()).add(p));
  }
  function soltar(ids: readonly string[], p: Promise<unknown>) {
    for (const id of ids) {
      const suyos = enCamino.get(id);
      suyos?.delete(p);
      if (suyos?.size === 0) enCamino.delete(id);
    }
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
    const mandar = (repite: boolean) =>
      dicho.mandar({ pendientes, otraVez: repite, clave }).catch((e: unknown) => {
        console.error(e);
        return null;
      });
    const trabajo = (async () => {
      const r = await mandar(otraVez);
      // Sin respuesta no se sabe si entró: se pregunta una vez más antes de decir que no.
      return sinSaber(r) && suya === persona ? mandar(true) : r;
    })();
    anotar(pendientes, trabajo);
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
    /** Espera a que termine lo que va en camino de ese pendiente. false: cambió la persona, ya no se manda. */
    async esperar(pendienteId: string): Promise<boolean> {
      const suyos = enCamino.get(pendienteId);
      if (!suyos) return true;
      const suya = persona;
      let reloj: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.all(suyos),
        new Promise((r) => (reloj = setTimeout(r, ESPERA_MAXIMA_MS))),
      ]);
      clearTimeout(reloj);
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

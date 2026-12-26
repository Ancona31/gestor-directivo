"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  colaSinAdelantos,
  conAdelantos,
  versionAlMandar,
  type Adelanto,
} from "@/lib/dominio/quirofano/mi-servicio/adelanto";
import {
  colaAcomodada,
  ordenVisto,
  textosDelOrden,
  type ColaAcomodable,
} from "@/lib/dominio/quirofano/mi-servicio/cola";
import type { OperacionMs } from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import type { QuedoMs } from "@/lib/dominio/quirofano/mi-servicio/comprobar";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  ResultadoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { ocupar } from "@/lib/navegacion/momento-seguro";
import { ordenarColaMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { useChoque } from "../useChoque";
import { conComprobacion, seQueda, SIN_SABER, sinRespuesta } from "./conComprobacion";

type Programar = Extract<OperacionMs, { op: "programar" }>;
type Rechazo = ResultadoMs<object> & { ok: false };

/**
 * Lo que se pinta antes de que la base conteste, en computadora y teléfono: la cirugía que se movió o se
 * programó («Guardando», en su lugar) y el acomodo a mano de la cola. Se dibuja encima de lo leído
 * (`adelanto.ts`): una relectura a medio guardar no lo mueve. Si la base no lo acepta, se quita y regresa.
 *
 * Los guardados van en fila, de uno en uno: soltar dos seguidas pinta las dos al momento, y la segunda se
 * manda cuando ya se sabe cómo quedó la primera.
 */
export function useAdelantos({
  lectura,
  cola: base,
  releer,
  alFallarCola,
}: {
  lectura: LecturaMiServicio | null;
  cola: ColaMs;
  /** Vuelve a leer la semana, la cola y los pendientes; la semana leída, o null si no se pudo. */
  releer: () => Promise<LecturaMiServicio | null>;
  /** El orden de la cola no se guardó, o no se sabe (`revisar` lo mira sin volver a mandarlo). */
  alFallarCola: (r: Rechazo, revisar: () => void) => void;
}) {
  const [adelantos, setAdelantos] = useState<readonly Adelanto[]>([]);
  const [orden, setOrden] = useState<{ base: ColaMs; cola: ColaMs } | null>(null);

  const pintada = useMemo(
    () => (lectura && adelantos.length ? conAdelantos(lectura, adelantos) : lectura),
    [lectura, adelantos],
  );
  const acomodada = orden?.base === base ? orden.cola : base;
  const cola = useMemo(() => colaSinAdelantos(acomodada, adelantos), [acomodada, adelantos]);

  /** La última lectura (la pintada por la pantalla o la que acaba de volver). */
  const ultima = useRef(lectura);
  useEffect(() => {
    ultima.current = lectura;
  }, [lectura]);
  const fila = useRef<Promise<unknown>>(Promise.resolve());
  const enFila = useRef(0);

  /**
   * Corre un guardado cuando le toca y vuelve a leer al terminar. Con `adelanto`, la cirugía se ve en su
   * lugar desde ya; se queda ahí hasta que la lectura la trae, o se quita si no quedó. `guardar` recibe
   * con qué versión mandarla.
   */
  const correr = useCallback(
    async <T extends object>(
      adelanto: Adelanto | null,
      guardar: (version: (c: CirugiaMs) => number) => Promise<ResultadoMs<T>>,
    ): Promise<ResultadoMs<T>> => {
      if (adelanto) setAdelantos((l) => [...l, adelanto]);
      const espero = enFila.current > 0;
      enFila.current += 1;
      // Mientras se guarda, lo que llega en vivo espera su turno.
      const soltar = ocupar("envio");
      let terminado: (r: ResultadoMs<T>) => void = () => undefined;
      const pronto = new Promise<ResultadoMs<T>>((x) => (terminado = x));
      const quitar = () => setAdelantos((l) => l.filter((a) => a.clave !== adelanto?.clave));
      const turno = fila.current.then(async () => {
        try {
          const r = await guardar((c) => (espero ? versionAlMandar(c, ultima.current) : c.version));
          if (!r.ok) {
            quitar();
            terminado(r);
            // Sin saber cómo quedó no hay red: releer daría lo mismo.
            if (r.pista !== SIN_SABER) ultima.current = (await releer()) ?? ultima.current;
            return r;
          }
          if (adelanto) {
            const { programacionId, version } = r as Partial<QuedoMs>;
            setAdelantos((l) =>
              l.map((a) =>
                a.clave === adelanto.clave
                  ? {
                      ...a,
                      version: version ?? a.cirugia.version,
                      cirugia: {
                        ...a.cirugia,
                        programacionId: programacionId || a.cirugia.programacionId,
                        version: version ?? a.cirugia.version,
                      },
                    }
                  : a,
              ),
            );
          }
          // Lo que sigue («Movida») no espera a esta lectura.
          terminado(r);
          const nueva = await releer();
          if (nueva) {
            ultima.current = nueva;
            quitar();
          }
          return r;
        } catch (e) {
          quitar();
          throw e;
        } finally {
          enFila.current -= 1;
          soltar();
        }
      });
      fila.current = turno.catch(() => undefined);
      return Promise.race([pronto, turno]);
    },
    [releer],
  );

  /**
   * La clave de programar esa en ese lugar: la misma mientras no se sepa si quedó. Repetirlo después de
   * perder la respuesta no la programa dos veces.
   */
  const claves = useRef(new Map<string, string>());
  const claveDe = useCallback((op: Programar): string => {
    const k = JSON.stringify([op.ref.id, op.lugar, op.duracionMin]);
    const clave = claves.current.get(k) ?? crypto.randomUUID();
    claves.current.set(k, clave);
    return clave;
  }, []);
  /** La base ya contestó: el siguiente intento es otro. */
  const soltarClave = useCallback((clave: string) => {
    for (const [k, v] of claves.current) if (v === clave) claves.current.delete(k);
  }, []);

  // ── La cola a mano ──
  const dudas = useRef(new Set<string>());
  const { guardar: guardarSinPisar, tarjeta: tarjetaDeCola } = useChoque(lectura?.zona);
  const guardarOrden = async (
    p: ColaAcomodable,
    ids: readonly string[],
    lista: readonly ItemColaMs[],
    soloRevisar = false,
  ) => {
    const r = await guardarSinPisar({
      envio: [p, ids],
      visto: ordenVisto(lista),
      lanzar: (visto, clave) =>
        conComprobacion({
          op: { op: "ordenarCola", cola: p, ids },
          lanzar: () =>
            ordenarColaMsAccion({ cola: p, ids: [...ids], visto, clave }).catch(sinRespuesta),
          antes: null,
          dudas: dudas.current,
          soloRevisar,
        }),
      textos: (d) =>
        textosDelOrden(d, ids, (id) => {
          const i = lista.find((x) => x.ref.id === id);
          return i && (i.paciente.nombre ?? i.paciente.iniciales);
        }),
    });
    if (!r.ok) {
      setOrden(null);
      // Se dejó el de la otra persona: se vuelve a leer y se ve.
      if (r.choque) return void releer();
      alFallarCola(r, () => void guardarOrden(p, ids, lista, true));
      if (seQueda(r) && r.pista === SIN_SABER) return;
    }
    void releer();
  };
  /** Se ve al soltar y se guarda para todo el servicio. Sin ids, vuelve al orden sugerido. */
  const acomodar = (p: ColaAcomodable, ids: readonly string[]) => {
    if (ids.length) setOrden({ base, cola: colaAcomodada(acomodada, p, ids) });
    void guardarOrden(p, ids, acomodada[p]);
  };

  return {
    lectura: pintada,
    cola,
    acomodar,
    tarjetaDeCola,
    correr,
    claveDe,
    soltarClave,
    /** Hay algo a la vista que la base no ha confirmado: no se imprime. */
    guardando: adelantos.some((a) => a.version === null),
  };
}

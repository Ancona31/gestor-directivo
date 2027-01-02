"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
import {
  bastanRenglones,
  conRenglones,
  juntarCenso,
  prioritariosSueltos,
  quedanALaVista,
  type RenglonesDelCenso,
  SIN_SUELTOS,
  type Sueltos,
  yaLeidos,
} from "@/lib/datos/censo/renglones";
import { llegaHasta, type Hasta } from "@/lib/en-vivo/cursor";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import type { LecturasAparte } from "@/lib/servidor/lecturas-aparte";
import { avisosDelJefe } from "./avisos-del-jefe";
import { useEnVivoDelPiso } from "./EnVivo";

/** Lo que enseña una pantalla del piso: el censo y lo demás suyo, leídos a la vez. */
interface Pagina<R> {
  censo: CensoDelDia | null;
  resto: R;
}
/** Lo leído suelto: los renglones y, con el último, lo demás de la pantalla completo. */
interface Leido<R> {
  sueltos: Sueltos;
  resto: R | null;
}
/** Las lecturas de `lecturas-aparte.ts` que traen solo a unos pacientes, y lo demás que trae cada una. */
type Lectura =
  | "renglonesDelCenso"
  | "hoyPorPaciente"
  | "pasePorPaciente"
  | "modoPorPaciente"
  | "pendientesPorPaciente";
type Resto<N extends Lectura> = NonNullable<
  Awaited<ReturnType<LecturasAparte[N]>>["valor"]
>["resto"];

/**
 * Suma una respuesta: lo demás de la pantalla va con el último que se leyó, no con el último que llegó. `pedidos`: por
 * quiénes se preguntó.
 */
export function sumar<R>(
  l: Leido<R>,
  llego: { renglones: RenglonesDelCenso; resto: R },
  cursor: string,
  pedidos?: Iterable<string>,
): Leido<R> {
  const sueltos = conRenglones(l.sueltos, llego.renglones, cursor, pedidos);
  return { sueltos, resto: sueltos.ultimo === l.sueltos.ultimo ? l.resto : llego.resto };
}

/** ¿Trae a todos los que se pidieron? De quien ya no está no hay renglón: lo dice `orden`. */
export const traeA = (r: RenglonesDelCenso, pedidos: Iterable<string>): boolean => {
  const leidos = new Set(r.pacientes.map((p) => p.estancia_id));
  const estan = new Set(r.orden);
  return [...pedidos].every((e) => leidos.has(e) || !estan.has(e));
};

const NINGUNO: ReadonlySet<string> = new Set();
const NADA: Leido<never> = { sueltos: SIN_SUELTOS, resto: null };

/** Lo leído suelto de cada página: al volver a ella (memoria-de-modulos.ts) se ve lo último que se vio. */
const recordados = new WeakMap<CensoDelDia, Leido<unknown>>();

/** Lo suelto sobre la página; lo demás va siempre con su censo. null: no cuadran y hay que releerla. */
function juntar<R>(p: Pagina<R>, cursor: string | null, l: Leido<R>): Pagina<R> | null {
  if (!p.censo || !l.sueltos.ultimo) return p;
  const censo = juntarCenso(p.censo, cursor, l.sueltos);
  if (!censo) return null;
  return censo === p.censo ? p : { censo, resto: l.resto as R };
}

/**
 * La página con lo que cambió después. Con el registro de cambios encendido, si todo lo que cambió es de unos
 * cuantos pacientes (también quien entró o salió) o del servicio entero, se leen solo sus renglones del censo y lo
 * demás de la pantalla (`lectura`); en cualquier otro caso se relee la página, como siempre.
 */
export function usePorPaciente<N extends Lectura, R extends Resto<N> | null>(
  censo: CensoDelDia | null,
  suyo: R,
  lectura: N,
): Pagina<R | Resto<N>> {
  type Todo = R | Resto<N>;
  const { cursor, porPaciente } = useEnVivoDelPiso();
  const [leido, setLeido] = useState<Leido<Todo>>(
    () => (censo && (recordados.get(censo) as Leido<Todo> | undefined)) ?? NADA,
  );
  // `suyo` llega con su censo: cambian los dos o ninguno.
  const pagina = useMemo<Pagina<Todo>>(() => ({ censo, resto: suyo }), [censo, suyo]);
  const junto = useMemo(() => juntar(pagina, cursor, leido), [pagina, cursor, leido]);

  const actual = useRef({ pagina, cursor, leido, llego: 0 });
  useEffect(() => {
    const { current: antes } = actual;
    const nueva = antes.pagina.censo !== censo || antes.llego === 0;
    actual.current = { pagina, cursor, leido, llego: nueva ? Date.now() : antes.llego };
  }, [pagina, censo, cursor, leido]);

  /** ¿Alcanza con leer a esos? */
  const alcanza = useCallback((estancias: ReadonlySet<string>) => {
    const a = actual.current;
    return a.pagina.censo !== null && bastanRenglones(a.cursor, estancias, Date.now() - a.llego);
  }, []);
  /**
   * Lee a esos (ninguno: solo lo del servicio), al menos `hasta` ahí. true: ya se ven; con `avisos`, también los del jefe
   * que se acaban de leer.
   */
  const leer = useCallback(
    (estancias: ReadonlySet<string>, hasta: Hasta, avisos = false): Promise<boolean> =>
      leerAparte(lectura as Lectura, { estancias: [...estancias] })
        .then((r) => {
          if (!r?.valor || r.cursor === null || !llegaHasta(r.cursor, hasta)) return false;
          const { renglones, resto } = r.valor;
          if (!traeA(renglones, estancias)) return false;
          const ahora = actual.current;
          const llego = { renglones, resto: resto as Resto<N> };
          const con = sumar<Todo>(ahora.leido, llego, r.cursor, estancias);
          if (!ahora.pagina.censo || !juntar(ahora.pagina, ahora.cursor, con)) return false;
          if (avisos && !quedanALaVista(ahora.cursor, con.sueltos, renglones.prioritarios))
            return false;
          actual.current = { ...ahora, leido: con };
          recordados.set(ahora.pagina.censo, con);
          setLeido(con);
          return true;
        }, fallaDeAccionCallada)
        .then((listo) => listo === true),
    [lectura],
  );

  useEffect(
    () =>
      porPaciente((estancias, hasta) => {
        if (!alcanza(estancias)) return null;
        if (yaLeidos(actual.current.leido.sueltos, estancias, hasta)) return Promise.resolve(true);
        return leer(estancias, hasta);
      }),
    [porPaciente, alcanza, leer],
  );

  // La hoja del aviso del jefe: lo último que se leyó, y cómo volver a leerlo sin la lista.
  const [yo] = useState(() => ({}));
  const avisos = prioritariosSueltos(cursor, leido.sueltos);
  useEffect(() => {
    avisosDelJefe.poner(yo, {
      leidos: avisos,
      releer: () =>
        alcanza(NINGUNO) ? leer(NINGUNO, { tx: [], cursor: actual.current.cursor }, true) : null,
    });
  }, [yo, avisos, alcanza, leer]);
  useEffect(() => () => avisosDelJefe.quitar(yo), [yo]);
  return junto ?? pagina;
}

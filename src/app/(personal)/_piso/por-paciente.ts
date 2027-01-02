"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
import {
  bastanRenglones,
  conRenglones,
  juntarCenso,
  type RenglonesDelCenso,
  SIN_SUELTOS,
  type Sueltos,
  yaLeidos,
} from "@/lib/datos/censo/renglones";
import { llegaHasta } from "@/lib/en-vivo/cursor";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import type { LecturasAparte } from "@/lib/servidor/lecturas-aparte";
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

/** Suma una respuesta: lo demás de la pantalla va con el último que se leyó, no con el último que llegó. */
export function sumar<R>(
  l: Leido<R>,
  llego: { renglones: RenglonesDelCenso; resto: R },
  cursor: string,
): Leido<R> {
  const sueltos = conRenglones(l.sueltos, llego.renglones, cursor);
  return { sueltos, resto: sueltos.ultimo === l.sueltos.ultimo ? l.resto : llego.resto };
}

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
 * cuantos pacientes que ya están, se leen solo sus renglones del censo y lo demás de la pantalla (`lectura`); en
 * cualquier otro caso se relee la página, como siempre.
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

  useEffect(
    () =>
      porPaciente((estancias, hasta) => {
        const a = actual.current;
        if (!a.pagina.censo) return null;
        if (!bastanRenglones(a.pagina.censo, a.cursor, estancias, Date.now() - a.llego))
          return null;
        if (yaLeidos(a.leido.sueltos, estancias, hasta)) return Promise.resolve(true);
        return leerAparte(lectura as Lectura, { estancias: [...estancias] })
          .then((r) => {
            if (!r?.valor || r.cursor === null || !llegaHasta(r.cursor, hasta)) return false;
            const { renglones, resto } = r.valor;
            const leidos = new Set(renglones.pacientes.map((p) => p.estancia_id));
            if (![...estancias].every((e) => leidos.has(e))) return false;
            const ahora = actual.current;
            const con = sumar<Todo>(ahora.leido, { renglones, resto: resto as Resto<N> }, r.cursor);
            if (!ahora.pagina.censo || !juntar(ahora.pagina, ahora.cursor, con)) return false;
            actual.current = { ...ahora, leido: con };
            recordados.set(ahora.pagina.censo, con);
            setLeido(con);
            return true;
          }, fallaDeAccionCallada)
          .then((listo) => listo === true);
      }),
    [porPaciente, lectura],
  );
  return junto ?? pagina;
}

/** El censo solo. */
export const useCensoPorPaciente = (censo: CensoDelDia): CensoDelDia =>
  usePorPaciente(censo, null, "renglonesDelCenso").censo ?? censo;

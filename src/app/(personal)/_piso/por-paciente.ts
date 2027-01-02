"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
import type { PorPaciente } from "@/lib/datos/censo/leer-renglones";
import {
  bastanRenglones,
  conRenglones,
  juntarCenso,
  SIN_SUELTOS,
  type Sueltos,
  yaLeidos,
} from "@/lib/datos/censo/renglones";
import { llegaHasta } from "@/lib/en-vivo/cursor";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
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
type Lector<R> = (
  estancias: string[],
) => Promise<{ cursor: string | null; valor: PorPaciente<R> | null }>;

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
 * cuantos pacientes que ya están, se leen solo sus renglones del censo y lo demás de la pantalla (`leer`); en
 * cualquier otro caso se relee la página, como siempre.
 */
export function usePorPaciente<R>(censo: CensoDelDia | null, resto: R, leer: Lector<R>): Pagina<R> {
  const { cursor, porPaciente } = useEnVivoDelPiso();
  const [leido, setLeido] = useState<Leido<R>>(
    () => (censo && (recordados.get(censo) as Leido<R> | undefined)) ?? NADA,
  );
  // `resto` llega con su censo: cambian los dos o ninguno.
  const pagina = useMemo(() => ({ censo, resto }), [censo, resto]);
  const junto = useMemo(() => juntar(pagina, cursor, leido), [pagina, cursor, leido]);

  const actual = useRef({ pagina, cursor, leido, llego: 0, leer });
  useEffect(() => {
    const { current: antes } = actual;
    const nueva = antes.pagina.censo !== censo || antes.llego === 0;
    actual.current = { pagina, cursor, leido, leer, llego: nueva ? Date.now() : antes.llego };
  }, [pagina, censo, cursor, leido, leer]);

  useEffect(
    () =>
      porPaciente((estancias, hasta) => {
        const a = actual.current;
        if (!a.pagina.censo) return null;
        if (!bastanRenglones(a.pagina.censo, a.cursor, estancias, Date.now() - a.llego))
          return null;
        if (yaLeidos(a.leido.sueltos, estancias, hasta)) return Promise.resolve(true);
        return a
          .leer([...estancias])
          .then((r) => {
            if (!r?.valor || r.cursor === null || !llegaHasta(r.cursor, hasta)) return false;
            const { renglones, resto: suyo } = r.valor;
            const leidos = new Set(renglones.pacientes.map((p) => p.estancia_id));
            if (![...estancias].every((e) => leidos.has(e))) return false;
            const ahora = actual.current;
            const con = {
              sueltos: conRenglones(ahora.leido.sueltos, renglones, r.cursor),
              resto: suyo,
            };
            if (!ahora.pagina.censo || !juntar(ahora.pagina, ahora.cursor, con)) return false;
            actual.current = { ...ahora, leido: con };
            recordados.set(ahora.pagina.censo, con);
            setLeido(con);
            return true;
          }, fallaDeAccionCallada)
          .then((listo) => listo === true);
      }),
    [porPaciente],
  );
  return junto ?? pagina;
}

const leerRenglones: Lector<null> = (estancias) => leerAparte("renglonesDelCenso", { estancias });

/** El censo solo. */
export const useCensoPorPaciente = (censo: CensoDelDia): CensoDelDia =>
  usePorPaciente(censo, null, leerRenglones).censo ?? censo;

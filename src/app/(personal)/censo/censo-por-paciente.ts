"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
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
import { useEnVivoDelPiso } from "../_piso/EnVivo";

/** Lo leído suelto de cada página: al volver a ella (memoria-de-modulos.ts) se ve lo último que se vio. */
const recordados = new WeakMap<CensoDelDia, Sueltos>();

/**
 * El censo de la página, con los renglones de quienes cambiaron después. Con el registro de cambios encendido, si
 * todo lo que cambió es de unos cuantos pacientes que ya están, se leen solo ellos; en cualquier otro caso se
 * relee la página, como siempre.
 */
export function useCensoPorPaciente(censo: CensoDelDia): CensoDelDia {
  const { cursor, porPaciente } = useEnVivoDelPiso();
  const [sueltos, setSueltos] = useState(() => recordados.get(censo) ?? SIN_SUELTOS);
  const junto = useMemo(() => juntarCenso(censo, cursor, sueltos), [censo, cursor, sueltos]);

  const actual = useRef({ censo, cursor, sueltos, llego: 0 });
  useEffect(() => {
    const { current: antes } = actual;
    const nueva = antes.censo !== censo || antes.llego === 0;
    actual.current = { censo, cursor, sueltos, llego: nueva ? Date.now() : antes.llego };
  }, [censo, cursor, sueltos]);

  useEffect(
    () =>
      porPaciente((estancias, hasta) => {
        const { censo: pagina, cursor: leida, llego, sueltos: antes } = actual.current;
        if (!bastanRenglones(pagina, leida, estancias, Date.now() - llego)) return null;
        if (yaLeidos(antes, estancias, hasta)) return Promise.resolve(true);
        return leerAparte("renglonesDelCenso", { estancias: [...estancias] })
          .then((r) => {
            if (!r?.valor || r.cursor === null || !llegaHasta(r.cursor, hasta)) return false;
            const leidos = new Set(r.valor.pacientes.map((p) => p.estancia_id));
            if (![...estancias].every((e) => leidos.has(e))) return false;
            const ahora = actual.current;
            const con = conRenglones(ahora.sueltos, r.valor, r.cursor);
            if (!juntarCenso(ahora.censo, ahora.cursor, con)) return false;
            actual.current = { ...ahora, sueltos: con };
            recordados.set(ahora.censo, con);
            setSueltos(con);
            return true;
          }, fallaDeAccionCallada)
          .then((listo) => listo === true);
      }),
    [porPaciente],
  );
  return junto ?? censo;
}

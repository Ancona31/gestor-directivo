"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { leerMeses, leerParaCapturar } from "@/app/(personal)/administrativo/acciones";
import type { Calendario } from "@/lib/dominio/agenda-calendario";
import { juntarLeido, type Leido, type ParaCapturar } from "@/lib/dominio/agenda-captura";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

export interface Lecturas {
  leido: Leido;
  /** Pide los meses que falten («AAAA-MM-01»). */
  pedir: (meses: readonly string[]) => void;
  /** ¿Ya están todos? */
  estan: (meses: readonly string[]) => boolean;
  fallo: boolean;
  /** Vuelve a leer lo que no es del mes a la vista. */
  releer: () => void;
}

/** El mes a la vista, siempre al día, y los demás que pide la hoja mientras está abierta. */
export function useLeido(calendario: Calendario): Lecturas {
  const [otros, setOtros] = useState<Calendario[]>([]);
  const [fallo, setFallo] = useState(false);
  const pedidos = useRef(new Set<string>());
  const leido = useMemo(() => juntarLeido([...otros, calendario]), [otros, calendario]);
  const { meses: listos } = leido;

  const pedir = useCallback(
    (meses: readonly string[]) => {
      const faltan = meses.filter((m) => !listos.has(m) && !pedidos.current.has(m));
      if (!faltan.length) return;
      for (const m of faltan) pedidos.current.add(m);
      void soloLeer(leerMeses, faltan)
        .catch(siFallaLaAccion(() => null))
        .then((r) => {
          setFallo(!r);
          if (r) setOtros((antes) => [...antes, ...r]);
          else for (const m of faltan) pedidos.current.delete(m);
        });
    },
    [listos],
  );
  const estan = useCallback(
    (meses: readonly string[]) => meses.every((m) => listos.has(m)),
    [listos],
  );
  const releer = useCallback(() => {
    pedidos.current.clear();
    setFallo(false);
    setOtros([]);
  }, []);
  return { leido, pedir, estan, fallo, releer };
}

/** Personas, recientes y vacaciones del año: se leen al abrir la hoja. */
export function useParaCapturar(): { para: ParaCapturar | null; fallo: boolean } {
  const [r, setR] = useState<{ para: ParaCapturar | null; fallo: boolean }>({
    para: null,
    fallo: false,
  });
  useEffect(() => {
    let vigente = true;
    void soloLeer(leerParaCapturar)
      .catch(siFallaLaAccion(() => null))
      .then((para) => {
        if (vigente) setR({ para, fallo: !para });
      });
    return () => {
      vigente = false;
    };
  }, []);
  return r;
}

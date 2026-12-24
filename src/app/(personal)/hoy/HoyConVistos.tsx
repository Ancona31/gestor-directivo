"use client";

import { useMemo } from "react";
import { sigueNuevo, useVistos } from "../_piso/vistos";
import { HoyEnElPiso, type PropsHoy } from "./HoyEnElPiso";

/** Resumen de piso sin la marca «Nuevo» en lo que quien mira acaba de ver en una ficha. */
export function HoyConVistos(props: PropsHoy) {
  const { hoy } = props;
  const vistos = useVistos();
  const alDia = useMemo(
    () =>
      vistos.size === 0
        ? hoy
        : {
            ...hoy,
            pendientes_por_tipo: hoy.pendientes_por_tipo.map((g) => ({
              ...g,
              pacientes: g.pacientes.map((x) =>
                x.nuevo && !sigueNuevo({ id: x.pendiente_id, nuevo: x.nuevo }, vistos)
                  ? { ...x, nuevo: false }
                  : x,
              ),
            })),
          },
    [hoy, vistos],
  );
  return <HoyEnElPiso {...props} hoy={alDia} />;
}

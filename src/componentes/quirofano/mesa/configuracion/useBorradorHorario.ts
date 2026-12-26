"use client";

import { useState } from "react";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import {
  abrirBorrador,
  dejarLoDeAhora,
  editarBorrador,
  releerBorrador,
  tocado,
} from "@/lib/dominio/quirofano/mesa/choque-horario";
import { mismosHorarios, type HorariosPorTurno } from "@/lib/dominio/quirofano/mesa/configuracion";

/**
 * Un horario a medias (1463). Si la pantalla se vuelve a leer porque otra persona guardó, lo que no se ha tocado se pone
 * al día y lo escrito se queda, junto con lo que se veía al tocarlo: al guardar, la base dice si otra persona ya cambió
 * esa misma hora.
 */
export function useBorradorHorario(guardado: HorariosPorTurno, versionActual: number | undefined) {
  const [b, setB] = useState(() => abrirBorrador(guardado));
  const [pintado, setPintado] = useState(guardado);
  if (!mismosHorarios(pintado, guardado)) {
    setPintado(guardado);
    setB(releerBorrador(b, guardado));
  }
  // Con la protección apagada manda la versión: la de cuando se empezó a editar.
  const [version, setVersion] = useState<number | undefined | "ahora">(versionActual);
  const editando = tocado(b);
  if (!editando && version !== versionActual) setVersion(versionActual);

  return {
    valor: b.valor,
    visto: b.visto,
    tocado: editando,
    version: version === "ahora" ? versionActual : version,
    editar: (h: HorariosPorTurno) => setB((x) => editarBorrador(x, h)),
    /** Lo escrito se tira: vuelve a lo guardado. */
    descartar: (h: HorariosPorTurno = guardado) => setB(abrirBorrador(h)),
    /** Quedó guardado: lo escrito es lo que hay mientras llega la lectura nueva. */
    quedo: () => setB((x) => abrirBorrador(x.valor)),
    dejar: (dato: DatoCambiado) => setB((x) => dejarLoDeAhora(x, dato)),
    /** La versión cambió: ya se avisó; el siguiente intento va con la de ahora. */
    reintentar: () => setVersion("ahora"),
  };
}

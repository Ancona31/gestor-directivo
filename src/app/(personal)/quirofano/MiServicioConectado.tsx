"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MiServicio } from "@/componentes/quirofano/mi-servicio/MiServicio";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { quitarDeLaBarra, yaSeQuito } from "@/lib/navegacion/direccion-propia";
import { useQuirofanoEnVivo } from "./_mi-servicio/enVivo";

/**
 * «Mi servicio» con datos reales: UNA carga por visita (la del servidor) para escritorio, plegable y
 * teléfono. En escritorio, cuando otra persona cambia algo de Quirófano en los días que se vigilan (los
 * que se ven y sus vecinos, `useCargaMs`), se lee de nuevo la página (tema `quirofano:<unidad>`; sin canal, el sondeo de la huella); el teléfono trae
 * su propia escucha (vuelve a leer solo la semana que muestra).
 */
export function MiServicioConectado({
  carga,
  yo,
  programarInicial,
  ...props
}: {
  carga: CargaMiServicio;
  /** La programación oficial que toca, solo a moderadores. */
  oficial: LecturaOficial | null;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo: string | null;
  urgencias: ReactNode;
  solicitaExterna: boolean;
  programarInicial: string | null;
  inicioBarra?: ReactNode;
  rutaAjustes: string | null;
}) {
  // Cada toque a «Programar» es una llegada, y se atiende una vez. Next conserva esta pantalla armada al salir: la
  // siguiente llegada la encuentra como se quedó, quizá con la anterior tomada. Con «atrás» no se llega de nuevo.
  const [llegada, setLlegada] = useState(() => ({
    n: 0,
    id: programarInicial && !yaSeQuito("programar", programarInicial) ? programarInicial : null,
  }));
  const montada = useRef(false);
  // Sin dependencias: la misma persona otra vez no cambia ninguna. Antes de pintar, para que nunca se vea la anterior.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- no se repite: al atenderla, sale de la barra.
  useLayoutEffect(() => {
    const primera = !montada.current;
    montada.current = true;
    const id = new URLSearchParams(window.location.search).get("programar")?.toLowerCase();
    const llego = !!id && id === programarInicial;
    const nueva = llego && !yaSeQuito("programar", id);
    if (llego) quitarDeLaBarra("programar");
    // Next pudo armarla oculta, con una que se dejó cargando: al verse por primera vez, solo vale la de la barra.
    const quien = nueva ? id : null;
    if (primera ? llegada.id !== quien : nueva) setLlegada((x) => ({ n: x.n + 1, id: quien }));
  });
  /** Ya se soltó o se programó: si la pantalla se vuelve a montar (girar la tableta), no se toma otra vez. */
  const alSoltarLlegada = useCallback(
    () => setLlegada((x) => (x.id === null ? x : { ...x, id: null })),
    [],
  );
  return (
    <MiServicio
      carga={carga}
      yo={yo}
      enVivo={(v) => <Escucha {...v} yo={yo} />}
      programarInicial={llegada.id}
      llegada={llegada.n}
      alSoltarLlegada={alSoltarLlegada}
      {...props}
    />
  );
}

function Escucha({
  huella,
  desde,
  hasta,
  yo,
}: {
  huella: string | null;
  desde: string;
  hasta: string;
  yo: string | null;
}) {
  useQuirofanoEnVivo(huella, desde, hasta, yo);
  return null;
}

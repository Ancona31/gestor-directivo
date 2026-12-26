"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { columnasPara, repartirEnColumnas } from "@/lib/dominio/tarjeta-paciente";

const HUECO = 12;

/**
 * La retícula pareja de la tarjeta (maqueta aprobada): cada bloque, en su orden, va a la columna
 * más baja; al plegar uno, los de abajo suben solos. Los bloques NO cambian de lugar en el árbol
 * (solo de posición): lo que tienen abierto adentro (una hoja, lo ya leído) no se pierde al
 * reacomodarse. Antes de medir (servidor, primer cuadro) van uno debajo de otro.
 * Con «reducir movimiento», se reacomodan sin deslizarse.
 * Mientras se oprime algo de adentro, nada se mueve: el dedo se levanta donde se apoyó y el toque cuenta.
 */
export function ReticulaPareja({ bloques }: { bloques: { clave: string; nodo: ReactNode }[] }) {
  const caja = useRef<HTMLDivElement>(null);
  const medirYa = useRef<(() => void) | null>(null);
  const soltar = useRef<(() => void) | null>(null);
  useEffect(() => () => soltar.current?.(), []);

  /** Pausa lo que se está acomodando hasta que se levante el dedo (y el toque ya haya llegado). */
  function oprimir() {
    const el = caja.current;
    if (soltar.current || !el) return;
    const quietas = new Set<Animation>();
    const aquietar = (nueva: boolean) => {
      for (const a of el.getAnimations({ subtree: true }))
        if (a instanceof CSSTransition && a.playState === "running") {
          // Se fija la hora: `pause()` solo espera al cuadro que sigue, y en lo que llega se movería.
          const va = nueva ? 0 : (a.currentTime ?? 0);
          a.pause();
          a.currentTime = va;
          quietas.add(a);
        }
    };
    aquietar(false);
    // Un acomodo ya medido puede llegar con el dedo abajo: espera sin haber dado ni un paso.
    const alEmpezar = () => aquietar(true);
    el.addEventListener("transitionrun", alEmpezar);
    // Si la tarjeta se encoge estando hasta abajo, el desplazamiento se recorrería.
    el.style.minHeight = `${el.offsetHeight}px`;
    const alLevantar = () => window.setTimeout(() => soltar.current?.());
    const levantar = ["pointerup", "pointercancel"] as const;
    for (const t of levantar) window.addEventListener(t, alLevantar, true);
    soltar.current = () => {
      soltar.current = null;
      el.removeEventListener("transitionrun", alEmpezar);
      for (const t of levantar) window.removeEventListener(t, alLevantar, true);
      el.style.minHeight = "";
      for (const a of quietas) if (a.playState === "paused") a.play();
      medirYa.current?.();
    };
  }

  const [medida, setMedida] = useState<{ ancho: number; alturas: Record<string, number> } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      if (soltar.current) return; // oprimido: se mide al soltar
      const alturas: Record<string, number> = {};
      for (const hijo of el.querySelectorAll<HTMLElement>(":scope > [data-bloque]"))
        alturas[hijo.dataset.bloque!] = hijo.offsetHeight;
      const ancho = el.clientWidth;
      setMedida((m) => {
        if (
          m &&
          Math.abs(m.ancho - ancho) < 1 &&
          Object.keys(alturas).length === Object.keys(m.alturas).length &&
          Object.entries(alturas).every(([k, h]) => Math.abs((m.alturas[k] ?? -1) - h) < 0.5)
        )
          return m;
        return { ancho, alturas };
      });
    };
    medirYa.current = medir;
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    for (const hijo of el.querySelectorAll<HTMLElement>(":scope > [data-bloque]")) o.observe(hijo);
    return () => {
      medirYa.current = null;
      o.disconnect();
    };
  }, [bloques.map((b) => b.clave).join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = medida ? columnasPara(medida.ancho) : 1;
  const reparto =
    medida && n > 1
      ? repartirEnColumnas(
          bloques.map((b) => medida.alturas[b.clave] ?? 0),
          n,
          HUECO,
        )
      : null;

  // El primer acomodo no se desliza (los bloques no entran volando desde la esquina).
  const [animable, setAnimable] = useState(false);
  const hayReparto = reparto !== null;
  useEffect(() => {
    if (!hayReparto || animable) return;
    const id = requestAnimationFrame(() => setAnimable(true));
    return () => cancelAnimationFrame(id);
  }, [hayReparto, animable]);

  return (
    <div
      ref={caja}
      data-reticula-tarjeta=""
      data-columnas={reparto ? n : 1}
      onPointerDownCapture={oprimir}
      className={reparto ? "relative" : "flex flex-col gap-3"}
      style={reparto ? { height: reparto.alto } : undefined}
    >
      {bloques.map((b, i) => {
        const lugar = reparto?.lugares[i];
        return (
          <div
            key={b.clave}
            data-bloque={b.clave}
            className={
              lugar
                ? animable
                  ? "absolute top-0 left-0 transition-transform duration-(--duracion-lenta) ease-(--ease-resorte) motion-reduce:transition-none"
                  : "absolute top-0 left-0"
                : "min-w-0"
            }
            style={
              lugar
                ? {
                    width: `calc((100% - ${(n - 1) * HUECO}px) / ${n})`,
                    transform: `translate3d(calc(${lugar.columna} * (100% + ${HUECO}px)), ${lugar.arriba}px, 0)`,
                  }
                : undefined
            }
          >
            {b.nodo}
          </div>
        );
      })}
    </div>
  );
}

"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { columnasPara, repartirEnColumnas } from "@/lib/dominio/tarjeta-paciente";

const HUECO = 12;

/** Lo que se espera el clic tras levantar el dedo: al tocar, el navegador lo manda después, aparte. */
const ESPERA_DEL_CLIC_MS = 350;
/** Nada se queda quieto más que esto, aunque nunca se sepa que se levantó el dedo. */
const TOPE_OPRIMIDO_MS = 1_500;

/** Dónde se ve cada bloque al oprimir. */
interface Quietos {
  columnas: number;
  alto: number;
  lugares: Record<string, string>;
}

/**
 * La retícula pareja de la tarjeta (maqueta aprobada): cada bloque, en su orden, va a la columna
 * más baja; al plegar uno, los de abajo suben solos. Los bloques NO cambian de lugar en el árbol
 * (solo de posición): lo que tienen abierto adentro (una hoja, lo ya leído) no se pierde al
 * reacomodarse. Antes de medir (servidor, primer cuadro) van uno debajo de otro.
 * Con «reducir movimiento», se reacomodan sin deslizarse.
 * Mientras se oprime algo de adentro, nada se mueve: el dedo se levanta donde se apoyó y el toque cuenta.
 * Cada bloque se fija donde se ve, sin pausar su animación: en WebKit la hora de la animación va adelante
 * de lo que se ve, y pausarla lo brincaba de debajo del dedo.
 */
export function ReticulaPareja({ bloques }: { bloques: { clave: string; nodo: ReactNode }[] }) {
  const caja = useRef<HTMLDivElement>(null);
  const medirYa = useRef<(() => void) | null>(null);
  /** Hay algo oprimido mientras corre este reloj; al vencer, se suelta. */
  const reloj = useRef(0);
  const [quietos, setQuietos] = useState<Quietos | null>(null);

  const [medida, setMedida] = useState<{ ancho: number; alturas: Record<string, number> } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      if (reloj.current) return; // oprimido: se mide al soltar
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

  const soltarEn = (ms: number) => {
    window.clearTimeout(reloj.current);
    reloj.current = window.setTimeout(() => {
      reloj.current = 0;
      setQuietos(null);
      medirYa.current?.();
    }, ms);
  };
  useEffect(() => {
    const alLevantar = () => reloj.current && soltarEn(ESPERA_DEL_CLIC_MS);
    const alTerminar = () => reloj.current && soltarEn(0);
    window.addEventListener("pointerup", alLevantar, true);
    window.addEventListener("pointercancel", alTerminar, true);
    window.addEventListener("click", alTerminar, true);
    return () => {
      window.removeEventListener("pointerup", alLevantar, true);
      window.removeEventListener("pointercancel", alTerminar, true);
      window.removeEventListener("click", alTerminar, true);
      // El reloj sigue: si la pantalla se oculta con el dedo abajo, al volver no queda nada fijo.
    };
  }, []);

  function oprimir() {
    const el = caja.current;
    if (!el) return;
    const yaQuieta = reloj.current !== 0;
    soltarEn(TOPE_OPRIMIDO_MS);
    if (yaQuieta) return;
    const marco = el.getBoundingClientRect();
    const escala = marco.width / el.offsetWidth || 1; // la tarjeta puede venir entrando
    const lugares: Quietos["lugares"] = {};
    for (const hijo of el.querySelectorAll<HTMLElement>(":scope > [data-bloque]")) {
      const r = hijo.getBoundingClientRect();
      const x = (r.left - marco.left) / escala;
      const y = (r.top - marco.top) / escala;
      // El que ya llegó conserva su lugar tal cual: al soltar no se anima.
      lugares[hijo.dataset.bloque!] =
        reparto && hijo.getAnimations().length === 0
          ? hijo.style.transform
          : `translate3d(${x}px, ${y}px, 0)`;
    }
    // En una columna, los bloques van uno debajo de otro: solo se fijan si algo se está moviendo.
    if (reparto || el.getAnimations({ subtree: true }).length > 0)
      setQuietos({ columnas: n, alto: marco.height / escala, lugares });
  }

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

  const columnas = quietos?.columnas ?? (reparto ? n : 1);
  const alto = quietos?.alto ?? reparto?.alto;

  return (
    <div
      ref={caja}
      data-reticula-tarjeta=""
      data-columnas={columnas}
      onPointerDownCapture={oprimir}
      className={alto === undefined ? "flex flex-col gap-3" : "relative"}
      style={alto === undefined ? undefined : { height: alto }}
    >
      {bloques.map((b, i) => {
        const lugar = reparto?.lugares[i];
        const transform = quietos
          ? quietos.lugares[b.clave]
          : lugar &&
            `translate3d(calc(${lugar.columna} * (100% + ${HUECO}px)), ${lugar.arriba}px, 0)`;
        return (
          <div
            key={b.clave}
            data-bloque={b.clave}
            className={
              alto === undefined
                ? "min-w-0"
                : animable && !quietos
                  ? "absolute top-0 left-0 transition-transform duration-(--duracion-lenta) ease-(--ease-resorte) motion-reduce:transition-none"
                  : "absolute top-0 left-0"
            }
            style={
              alto === undefined
                ? undefined
                : {
                    width: `calc((100% - ${(columnas - 1) * HUECO}px) / ${columnas})`,
                    transform,
                    // Un bloque que llega con el dedo abajo espera a que se levante.
                    visibility: transform ? undefined : "hidden",
                  }
            }
          >
            {b.nodo}
          </div>
        );
      })}
    </div>
  );
}

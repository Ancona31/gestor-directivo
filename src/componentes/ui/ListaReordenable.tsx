"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";
import { Resorte, type ParametrosResorte } from "./resorte";

export interface ElementoReordenable {
  clave: string;
  /** Nombre para el asa y los anuncios ("Mover NSS"). */
  etiqueta: string;
  contenido: ReactNode;
}

export interface PropsListaReordenable {
  elementos: readonly ElementoReordenable[];
  /** Sin esto la lista no se reordena (no hay asa). `destino` es el índice nuevo. */
  alMover?: (clave: string, destino: number) => void;
  /** Nombre accesible de la lista. */
  etiqueta: string;
  className?: string;
}

const RESORTE_FILAS: ParametrosResorte = { amortiguacion: 1, respuesta: 0.28 };

interface Sesion {
  clave: string;
  y0: number;
  origen: number;
  destino: number;
  alto: number;
  filas: HTMLElement[];
  vecinas: Resorte[];
  propia: Resorte | null;
  dy: number;
}

function pintar(el: HTMLElement | undefined, y: number) {
  if (el) el.style.transform = Math.abs(y) < 0.01 ? "" : `translate3d(0, ${y}px, 0)`;
}

/**
 * Lista que se reordena tomando el asa (ratón, lápiz o dedo: sirve en tableta). La fila sigue al
 * puntero 1:1 desde donde se tomó; las demás se apartan con un resorte crítico; al soltar se
 * asienta en su hueco y entonces avisa (`alMover`). Teclado: en el asa, ↑ ↓ mueven la fila.
 * Movimiento reducido: resortes cortos sin rebote (resorte.ts).
 */
export function ListaReordenable({
  elementos,
  alMover,
  etiqueta,
  className,
}: PropsListaReordenable) {
  const lista = useRef<HTMLUListElement>(null);
  const sesion = useRef<Sesion | null>(null);
  const pendiente = useRef<Sesion | null>(null);
  const enfocar = useRef<string | null>(null);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const idAyuda = useId();
  const alMoverRef = useRef(alMover);
  useEffect(() => {
    alMoverRef.current = alMover;
  });

  const limpiar = useCallback((s: Sesion) => {
    s.propia?.detener();
    for (const r of s.vecinas) r.detener();
    for (const f of s.filas) pintar(f, 0);
  }, []);

  const firma = elementos.map((e) => e.clave).join("|");
  useLayoutEffect(() => {
    const s = pendiente.current;
    if (s) {
      pendiente.current = null;
      limpiar(s);
    }
    const clave = enfocar.current;
    if (clave) {
      enfocar.current = null;
      lista.current
        ?.querySelector<HTMLElement>(`[data-asa="${CSS.escape(clave)}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [firma, limpiar]);

  const anunciar = useCallback(
    (clave: string, destino: number) => {
      const e = elementos.find((x) => x.clave === clave);
      if (e) setAnuncio(`${e.etiqueta}: lugar ${destino + 1} de ${elementos.length}.`);
    },
    [elementos],
  );

  function alPresionar(e: EventoPuntero<HTMLButtonElement>, clave: string) {
    if (!alMover || e.button !== 0 || sesion.current || pendiente.current || !lista.current) return;
    const filas = Array.from(lista.current.querySelectorAll<HTMLElement>(":scope > li"));
    const origen = filas.findIndex((f) => f.dataset.clave === clave);
    if (origen < 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const alto = filas[origen].getBoundingClientRect().height;
    sesion.current = {
      clave,
      y0: e.clientY,
      origen,
      destino: origen,
      alto,
      filas,
      vecinas: filas.map((f) => new Resorte(0, RESORTE_FILAS, (y) => pintar(f, y))),
      propia: null,
      dy: 0,
    };
    setArrastrando(clave);
  }

  function alMoverPuntero(e: EventoPuntero<HTMLButtonElement>) {
    const s = sesion.current;
    if (!s) return;
    const n = s.filas.length;
    // Resistencia en los extremos: no se sale de la lista.
    const min = -s.origen * s.alto - s.alto * 0.35;
    const max = (n - 1 - s.origen) * s.alto + s.alto * 0.35;
    s.dy = Math.max(min, Math.min(max, e.clientY - s.y0));
    pintar(s.filas[s.origen], s.dy);
    const destino = Math.max(0, Math.min(n - 1, s.origen + Math.round(s.dy / s.alto)));
    if (destino === s.destino) return;
    s.destino = destino;
    s.filas.forEach((_, i) => {
      if (i === s.origen) return;
      const y = i < s.origen && i >= destino ? s.alto : i > s.origen && i <= destino ? -s.alto : 0;
      if (s.vecinas[i].destino !== y) s.vecinas[i].ir(y);
    });
  }

  function alSoltar(cancelar: boolean) {
    const s = sesion.current;
    if (!s) return;
    sesion.current = null;
    if (cancelar && s.destino !== s.origen) {
      s.destino = s.origen;
      s.vecinas.forEach((r, i) => i !== s.origen && r.ir(0));
    }
    const fila = s.filas[s.origen];
    const propia = new Resorte(s.dy, RESORTE_FILAS, (y) => pintar(fila, y));
    s.propia = propia;
    propia.ir((s.destino - s.origen) * s.alto, {
      alReposo: () => {
        setArrastrando(null);
        if (s.destino !== s.origen) {
          pendiente.current = s;
          enfocar.current = s.clave;
          alMoverRef.current?.(s.clave, s.destino);
          anunciar(s.clave, s.destino);
        } else limpiar(s);
      },
    });
  }

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>, clave: string, i: number) {
    if (!alMover) return;
    if (e.key === "Escape" && sesion.current) {
      e.preventDefault();
      e.stopPropagation();
      alSoltar(true);
      return;
    }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const j = Math.max(0, Math.min(elementos.length - 1, i + (e.key === "ArrowUp" ? -1 : 1)));
    if (j === i) return;
    enfocar.current = clave;
    alMover(clave, j);
    anunciar(clave, j);
  }

  return (
    <>
      {alMover ? (
        <>
          <span id={idAyuda} className="sr-only">
            Arrastra para mover, o usa las flechas arriba y abajo.
          </span>
          <span aria-live="polite" className="sr-only">
            {anuncio}
          </span>
        </>
      ) : null}
      <ul
        ref={lista}
        aria-label={etiqueta}
        className={clases("relative list-none pl-0", className)}
      >
        {elementos.map((el, i) => (
          <li
            key={el.clave}
            data-clave={el.clave}
            data-arrastrada={arrastrando === el.clave || undefined}
            className="fila-reordenable relative flex items-center"
          >
            <div className="min-w-0 flex-1">{el.contenido}</div>
            {alMover ? (
              <button
                type="button"
                data-asa={el.clave}
                aria-label={`Mover ${el.etiqueta}`}
                aria-describedby={idAyuda}
                onPointerDown={(e) => alPresionar(e, el.clave)}
                onPointerMove={alMoverPuntero}
                onPointerUp={() => alSoltar(false)}
                onPointerCancel={() => alSoltar(true)}
                onKeyDown={(e) => alTeclear(e, el.clave, i)}
                className="relative inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-[7px] text-texto-terciario after:absolute after:-inset-1 after:content-[''] hover:text-texto-secundario focus-visible:text-acento active:cursor-grabbing"
              >
                <Icono nombre="asa" tamano={16} grosor={2.2} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

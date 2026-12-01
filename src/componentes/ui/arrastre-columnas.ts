"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as EventoPuntero,
  type RefObject,
} from "react";
import { Resorte, type ParametrosResorte } from "./resorte";

/**
 * Arrastrar encabezados para reordenar columnas de una tabla densa (escritorio, ratón o lápiz).
 * Movimiento según la skill apple-design: la columna sigue al puntero 1:1 respetando dónde se
 * tomó; las vecinas se apartan con un resorte crítico (interrumpible: si el puntero regresa,
 * vuelven desde donde iban); al soltar, la columna se asienta en su hueco con el mismo resorte y
 * solo entonces se avisa el nuevo orden (la tabla se vuelve a pintar en su lugar, sin salto).
 * Umbral de 6 px antes de arrancar (un clic sigue ordenando). Escape cancela. Con movimiento
 * reducido el resorte no rebota y es corto (resorte.ts).
 *
 * Todo es imperativo sobre el DOM de las celdas (`data-columna`): nada re-renderiza React
 * mientras se arrastra.
 */

const UMBRAL_PX = 6;
const BORDE_AUTODESPLAZAR = 48;
const RESORTE_COLUMNAS: ParametrosResorte = { amortiguacion: 1, respuesta: 0.28 };

interface Hueco {
  clave: string;
  izq: number;
  ancho: number;
}

interface Sesion {
  clave: string;
  x0: number;
  xActual: number;
  scroll0: number;
  iniciado: boolean;
  huecos: Hueco[];
  origen: number;
  destino: number;
  celdas: Map<string, HTMLElement[]>;
  vecinas: Map<string, Resorte>;
  propia: Resorte | null;
  cuadro: number;
}

export interface OpcionesArrastre {
  tabla: RefObject<HTMLTableElement | null>;
  contenedor: RefObject<HTMLElement | null>;
  /** Claves de las columnas movibles visibles, en el orden en que se pintan. */
  movibles: readonly string[];
  /** Al asentarse: `destino` es el índice nuevo entre `movibles`. */
  alSoltar: (clave: string, destino: number) => void;
}

function pintar(celdas: readonly HTMLElement[] | undefined, x: number) {
  if (!celdas) return;
  const t = Math.abs(x) < 0.01 ? "" : `translate3d(${x}px, 0, 0)`;
  for (const el of celdas) el.style.transform = t;
}

export function useArrastreColumnas({ tabla, contenedor, movibles, alSoltar }: OpcionesArrastre) {
  const sesion = useRef<Sesion | null>(null);
  /** Celdas con transformación pendiente de limpiar tras volver a pintar en el orden nuevo. */
  const pendiente = useRef<Sesion | null>(null);
  const suprimir = useRef(false);
  const movRef = useRef(movibles);
  const alSoltarRef = useRef(alSoltar);
  useEffect(() => {
    movRef.current = movibles;
    alSoltarRef.current = alSoltar;
  });

  const limpiar = useCallback((s: Sesion) => {
    cancelAnimationFrame(s.cuadro);
    s.propia?.detener();
    for (const r of s.vecinas.values()) r.detener();
    for (const lista of s.celdas.values())
      for (const el of lista) {
        el.style.transform = "";
        delete el.dataset.arrastrada;
      }
    document.documentElement.style.removeProperty("cursor");
  }, []);

  /** Llamar en un efecto de diseño cuando cambie el orden: quita las transformaciones antes de pintar. */
  const asentar = useCallback(() => {
    const s = pendiente.current;
    if (!s) return;
    pendiente.current = null;
    limpiar(s);
  }, [limpiar]);

  const calcularDestino = useCallback((s: Sesion, dx: number) => {
    const h = s.huecos[s.origen];
    const centro = h.izq + h.ancho / 2 + dx;
    let destino = 0;
    s.huecos.forEach((o, i) => {
      if (i !== s.origen && o.izq + o.ancho / 2 < centro) destino++;
    });
    return destino;
  }, []);

  const moverVecinas = useCallback((s: Sesion) => {
    const ancho = s.huecos[s.origen].ancho;
    s.huecos.forEach((o, i) => {
      if (i === s.origen) return;
      let x = 0;
      if (i < s.origen && i >= s.destino) x = ancho;
      else if (i > s.origen && i <= s.destino) x = -ancho;
      const r = s.vecinas.get(o.clave);
      if (r && r.destino !== x) r.ir(x);
    });
  }, []);

  const desplazamiento = useCallback(
    (s: Sesion) => s.xActual - s.x0 + ((contenedor.current?.scrollLeft ?? 0) - s.scroll0),
    [contenedor],
  );

  const actualizar = useCallback(
    (s: Sesion) => {
      const dx = desplazamiento(s);
      pintar(s.celdas.get(s.clave), dx);
      const destino = calcularDestino(s, dx);
      if (destino !== s.destino) {
        s.destino = destino;
        moverVecinas(s);
      }
    },
    [calcularDestino, desplazamiento, moverVecinas],
  );

  const iniciar = useCallback(
    (s: Sesion) => {
      const t = tabla.current;
      if (!t) return false;
      const base = t.getBoundingClientRect().left;
      const huecos: Hueco[] = [];
      for (const clave of movRef.current) {
        const th = t.querySelector<HTMLElement>(`thead th[data-columna="${CSS.escape(clave)}"]`);
        if (!th) return false;
        const r = th.getBoundingClientRect();
        huecos.push({ clave, izq: r.left - base, ancho: r.width });
        s.celdas.set(
          clave,
          Array.from(t.querySelectorAll<HTMLElement>(`[data-columna="${CSS.escape(clave)}"]`)),
        );
      }
      s.huecos = huecos;
      s.origen = huecos.findIndex((h) => h.clave === s.clave);
      if (s.origen < 0) return false;
      s.destino = s.origen;
      for (const h of huecos) {
        if (h.clave === s.clave) continue;
        const celdas = s.celdas.get(h.clave);
        s.vecinas.set(h.clave, new Resorte(0, RESORTE_COLUMNAS, (x) => pintar(celdas, x)));
      }
      for (const el of s.celdas.get(s.clave) ?? []) el.dataset.arrastrada = "";
      document.documentElement.style.cursor = "grabbing";
      s.iniciado = true;
      // Autodesplazamiento cerca de los bordes del contenedor.
      const paso = () => {
        const c = contenedor.current;
        if (c && sesion.current === s) {
          const r = c.getBoundingClientRect();
          const izq = s.xActual - r.left;
          const der = r.right - s.xActual;
          const v =
            der < BORDE_AUTODESPLAZAR
              ? (BORDE_AUTODESPLAZAR - der) / 3
              : izq < BORDE_AUTODESPLAZAR
                ? -(BORDE_AUTODESPLAZAR - izq) / 3
                : 0;
          if (v !== 0) {
            const antes = c.scrollLeft;
            c.scrollLeft += v;
            if (c.scrollLeft !== antes) actualizar(s);
          }
          s.cuadro = requestAnimationFrame(paso);
        }
      };
      s.cuadro = requestAnimationFrame(paso);
      return true;
    },
    [actualizar, contenedor, tabla],
  );

  const soltar = useCallback(
    (s: Sesion, cancelar: boolean) => {
      cancelAnimationFrame(s.cuadro);
      if (cancelar) s.destino = s.origen;
      moverVecinas(s);
      const h = s.huecos;
      const ancho = h[s.origen].ancho;
      const destinoIzq =
        s.destino > s.origen
          ? h[s.destino].izq + h[s.destino].ancho - ancho
          : s.destino < s.origen
            ? h[s.destino].izq
            : h[s.origen].izq;
      const desde = desplazamiento(s);
      const final = destinoIzq - h[s.origen].izq;
      const celdas = s.celdas.get(s.clave);
      const propia = new Resorte(desde, RESORTE_COLUMNAS, (x) => pintar(celdas, x));
      s.propia = propia;
      document.documentElement.style.removeProperty("cursor");
      propia.ir(final, {
        alReposo: () => {
          for (const r of s.vecinas.values()) r.detener();
          if (s.destino !== s.origen) {
            // Las celdas se quedan donde se ven hasta que la tabla se pinte en el orden nuevo.
            pendiente.current = s;
            alSoltarRef.current(s.clave, s.destino);
          } else limpiar(s);
        },
      });
    },
    [desplazamiento, limpiar, moverVecinas],
  );

  useEffect(() => {
    const alMover = (e: PointerEvent) => {
      const s = sesion.current;
      if (!s) return;
      s.xActual = e.clientX;
      if (!s.iniciado) {
        if (Math.abs(e.clientX - s.x0) < UMBRAL_PX) return;
        if (!iniciar(s)) {
          sesion.current = null;
          return;
        }
      }
      e.preventDefault();
      actualizar(s);
    };
    const terminar = (cancelar: boolean) => {
      const s = sesion.current;
      sesion.current = null;
      if (!s?.iniciado) return;
      suprimir.current = true;
      setTimeout(() => (suprimir.current = false), 0);
      soltar(s, cancelar);
    };
    const alSoltarPuntero = () => terminar(false);
    const alCancelar = () => terminar(true);
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sesion.current?.iniciado) {
        e.preventDefault();
        e.stopPropagation();
        terminar(true);
      }
    };
    window.addEventListener("pointermove", alMover, { passive: false });
    window.addEventListener("pointerup", alSoltarPuntero);
    window.addEventListener("pointercancel", alCancelar);
    window.addEventListener("keydown", alTeclear, true);
    return () => {
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alSoltarPuntero);
      window.removeEventListener("pointercancel", alCancelar);
      window.removeEventListener("keydown", alTeclear, true);
      const s = sesion.current ?? pendiente.current;
      if (s) limpiar(s);
    };
  }, [actualizar, iniciar, limpiar, soltar]);

  const alPresionar = useCallback(
    (e: EventoPuntero<HTMLElement>, clave: string) => {
      // Táctil: la tabla se desplaza con el dedo; en tableta se ordena desde el panel «Columnas».
      if (e.button !== 0 || e.pointerType === "touch") return;
      if (sesion.current || pendiente.current) return;
      sesion.current = {
        clave,
        x0: e.clientX,
        xActual: e.clientX,
        scroll0: contenedor.current?.scrollLeft ?? 0,
        iniciado: false,
        huecos: [],
        origen: -1,
        destino: -1,
        celdas: new Map(),
        vecinas: new Map(),
        propia: null,
        cuadro: 0,
      };
    },
    [contenedor],
  );

  /** true justo después de soltar un arrastre: el clic que lo sigue no ordena. */
  const suprimirClic = useCallback(() => suprimir.current, []);

  return { alPresionar, suprimirClic, asentar };
}

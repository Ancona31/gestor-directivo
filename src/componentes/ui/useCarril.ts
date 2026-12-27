"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { indiceTrasCambio } from "@/lib/dominio/pase/en-vivo";

/** Sin moverse este rato, el carril ya se detuvo. */
const QUIETO_MS = 160;

/** Dónde queda el carril con esa tarjeta en su lugar (la última puede topar antes con la orilla). */
function lugarDe(c: HTMLElement, n: number, alinear: "centro" | "inicio"): number | null {
  const el = c.children[n] as HTMLElement | undefined;
  if (!el) return null;
  const x =
    alinear === "centro"
      ? el.offsetLeft - (c.clientWidth - el.clientWidth) / 2
      : el.offsetLeft - (c.children[0] as HTMLElement).offsetLeft;
  return Math.max(0, Math.min(x, c.scrollWidth - c.clientWidth));
}

function masCercana(c: HTMLElement, alinear: "centro" | "inicio"): number {
  let mejor = 0;
  let distancia = Number.POSITIVE_INFINITY;
  for (let n = 0; n < c.children.length; n++) {
    const d = Math.abs(lugarDe(c, n, alinear)! - c.scrollLeft);
    if (d < distancia) {
      distancia = d;
      mejor = n;
    }
  }
  return mejor;
}

/**
 * El lugar en una lista que cambia sola: si entra o sale alguien, se sigue en el mismo por su id.
 *
 * El número va junto con la lista en que se escogió. Un toque y una lectura fresca pueden llegar a la
 * vez: con el número suelto, el toque hecho sobre la lista de antes caía en otro de la nueva.
 * `ponerEn` es para quien cambia la lista a propósito (un filtro) y ya sabe el lugar en ella.
 */
export function useLugarEnLista(
  ids: readonly string[],
  inicial: () => number,
  /** Con una última tarjeta que no es de nadie («Fin»), se puede quedar en ella. */
  conFin = false,
): {
  indice: number;
  lista: string;
  setIndice: (n: number) => void;
  ponerEn: (ids: readonly string[], n: number) => void;
} {
  const lista = ids.join(" ");
  const [lugar, setLugar] = useState(() => ({ ids, lista, n: inicial() }));
  let { n } = lugar;
  if (lugar.lista !== lista) {
    n = indiceTrasCambio(lugar.ids, ids, n);
    if (!conFin) n = Math.max(0, Math.min(n, ids.length - 1));
    setLugar({ ids, lista, n });
  }
  const { ids: enIds, lista: enLista } = lugar;
  const setIndice = useCallback(
    (a: number) => setLugar({ ids: enIds, lista: enLista, n: a }),
    [enIds, enLista],
  );
  const ponerEn = useCallback(
    (otros: readonly string[], a: number) => setLugar({ ids: otros, lista: otros.join(" "), n: a }),
    [],
  );
  return { indice: n, lista, setIndice, ponerEn };
}

/**
 * Un carril de tarjetas que se desliza (scroll-snap): el índice sale de la posición del carril y los
 * botones o el teclado lo llevan con `irA`. Detenido, el índice es siempre el de la tarjeta a la vista.
 *
 *  · Camino a un destino, la tarjeta más cercana todavía es la de antes: no se mide hasta llegar.
 *  · Si algo lo detiene antes (el impulso del dedo, un giro), se le vuelve a llevar dos veces; si aun
 *    así no llega, manda lo que se ve.
 *  · Si cambia la lista o el ancho, se queda en su tarjeta, sin animar y nunca con el dedo encima.
 *
 * `indice`, `lista` y `setIndice` son los de `useLugarEnLista`.
 * `aLaVista()` dice qué tarjeta se está viendo, o null si el carril no está en pantalla.
 * `alQuedarQuieto(f)`: si lo mueve el dedo, llama a `f` cuando se detenga y devuelve cómo dejar de
 * esperar. Quieto, o camino a un destino (al que se acomoda solo si cambia la lista), devuelve null. Quitar una tarjeta a medio deslizar deja a la vista a otra que la del dedo.
 */
export function useCarril({
  activo,
  lista,
  indice,
  alinear,
  reducido,
  setIndice,
  alTocar,
}: {
  activo: boolean;
  lista: string;
  indice: number;
  alinear: "centro" | "inicio";
  reducido: boolean;
  setIndice: (n: number) => void;
  /** Alguien puso el dedo en el carril. */
  alTocar?: () => void;
}): {
  carril: RefObject<HTMLDivElement | null>;
  irA: (n: number, instantaneo?: boolean) => void;
  aLaVista: () => number | null;
  alQuedarQuieto: (f: () => void) => (() => void) | null;
} {
  const carril = useRef<HTMLDivElement>(null);
  // Dónde está (o va) el carril, al instante: no espera a que React pinte el índice nuevo. Una lectura
  // fresca que llega entre el deslizamiento y ese pintado lo recolocaba en la tarjeta de antes.
  const donde = useRef(indice);
  const yendoA = useRef<number | null>(null);
  const intentos = useRef(0);
  const tocando = useRef(false);
  const esperarQuieto = useRef<() => void>(() => {});
  const moviendose = useRef(false);
  const alQuieto = useRef(new Set<() => void>());
  const alQuedarQuieto = useCallback((f: () => void) => {
    if (!moviendose.current || yendoA.current !== null) return null;
    const oyentes = alQuieto.current;
    oyentes.add(f);
    return () => void oyentes.delete(f);
  }, []);
  const avisarToque = useRef(alTocar);
  useEffect(() => {
    avisarToque.current = alTocar;
  }, [alTocar]);

  const llevar = useCallback(
    (n: number, behavior: ScrollBehavior) => {
      const c = carril.current;
      const left = c && c.getClientRects().length > 0 ? lugarDe(c, n, alinear) : null;
      if (left !== null) c!.scrollTo({ left, behavior });
      return left !== null;
    },
    [alinear],
  );

  const irA = useCallback(
    (n: number, instantaneo = false) => {
      donde.current = n;
      setIndice(n);
      if (!llevar(n, reducido || instantaneo ? "instant" : "smooth")) return;
      yendoA.current = n;
      intentos.current = 0;
      esperarQuieto.current();
    },
    [llevar, reducido, setIndice],
  );

  // Si el índice cambió sin que el carril lo pidiera (llegó otra lista), el carril va a él. Todo esto,
  // antes de pintar: un toque entre el pintado y el acomodo se perdía.
  useLayoutEffect(() => {
    if (donde.current === indice) return;
    donde.current = indice;
    if (tocando.current || !llevar(indice, "instant")) return;
    yendoA.current = indice;
    intentos.current = 0;
    esperarQuieto.current();
  }, [indice, lista, llevar]);

  const aLaVista = useCallback(() => {
    const c = carril.current;
    return c && c.getClientRects().length > 0 ? masCercana(c, alinear) : null;
  }, [alinear]);

  useLayoutEffect(() => {
    const c = carril.current;
    if (!c || !activo) return;
    let cuadro = 0;
    let quieto = 0;
    // Solo el ancho: el teclado del teléfono cambia el alto y no mueve las tarjetas.
    let ancho = c.clientWidth;
    // Recién girado, el desplazamiento todavía es el de antes: medir ahí regresaba a la tarjeta
    // anterior. Lo acomoda `colocar`, en cuanto se avisa del cambio de ancho.
    const recienGirado = () => c.clientWidth > 0 && c.clientWidth !== ancho;
    const seDetuvo = () => {
      moviendose.current = false;
      const oyentes = [...alQuieto.current];
      alQuieto.current.clear();
      for (const f of oyentes) f();
    };
    const medir = () => {
      cuadro = 0;
      if (recienGirado()) return;
      const mejor = masCercana(c, alinear);
      if (yendoA.current !== null && yendoA.current !== mejor) return;
      yendoA.current = null;
      if (donde.current === mejor) return;
      donde.current = mejor;
      setIndice(mejor);
    };
    const alDetenerse = () => {
      clearTimeout(quieto);
      if (tocando.current || recienGirado()) return;
      const destino = yendoA.current;
      if (destino !== null && destino !== masCercana(c, alinear) && intentos.current < 2) {
        intentos.current += 1;
        if (llevar(destino, intentos.current === 1 && !reducido ? "smooth" : "instant")) {
          esperar();
          return;
        }
      }
      yendoA.current = null;
      medir();
      seDetuvo();
    };
    // Safari de antes de la 26 no tiene «scrollend»: cuenta un rato sin moverse.
    const esperar = () => {
      moviendose.current = true;
      clearTimeout(quieto);
      quieto = window.setTimeout(alDetenerse, QUIETO_MS);
    };
    esperarQuieto.current = esperar;
    const colocar = () => {
      yendoA.current = null;
      if (tocando.current || !llevar(donde.current, "instant")) return;
      yendoA.current = donde.current;
      intentos.current = 0;
      esperar();
    };
    colocar();

    const alDesplazar = () => {
      esperar();
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    // El dedo manda.
    const alPoner = () => {
      tocando.current = true;
      moviendose.current = true;
      yendoA.current = null;
      avisarToque.current?.();
    };
    const alRodar = () => {
      yendoA.current = null;
    };
    const alSoltar = () => {
      tocando.current = false;
      esperar();
    };
    const alCambiarTamano = new ResizeObserver(() => {
      if (c.clientWidth === ancho) return;
      ancho = c.clientWidth;
      colocar();
    });
    alCambiarTamano.observe(c);
    c.addEventListener("scroll", alDesplazar, { passive: true });
    c.addEventListener("scrollend", alDetenerse);
    c.addEventListener("touchstart", alPoner, { passive: true });
    c.addEventListener("wheel", alRodar, { passive: true });
    c.addEventListener("touchend", alSoltar, { passive: true });
    c.addEventListener("touchcancel", alSoltar, { passive: true });
    return () => {
      clearTimeout(quieto);
      cancelAnimationFrame(cuadro);
      esperarQuieto.current = () => {};
      alCambiarTamano.disconnect();
      c.removeEventListener("scroll", alDesplazar);
      c.removeEventListener("scrollend", alDetenerse);
      c.removeEventListener("touchstart", alPoner);
      c.removeEventListener("wheel", alRodar);
      c.removeEventListener("touchend", alSoltar);
      c.removeEventListener("touchcancel", alSoltar);
    };
  }, [activo, lista, alinear, reducido, llevar, setIndice]);

  // El dedo sigue puesto aunque cambie la lista; al dejar el carril, ya no.
  useEffect(() => {
    const oyentes = alQuieto.current;
    return () => {
      tocando.current = false;
      moviendose.current = false;
      for (const f of oyentes) f();
      oyentes.clear();
    };
  }, [activo]);

  return { carril, irA, aLaVista, alQuedarQuieto };
}

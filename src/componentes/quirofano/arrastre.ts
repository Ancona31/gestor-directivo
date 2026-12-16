"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { ObjetivoSoltar } from "@/lib/dominio/quirofano/tablero/ocupacion";
import type { TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";

/**
 * Arrastrar y soltar del tablero con eventos de puntero (ratón, dedo y pluma), sin librería.
 *
 * - Ratón: basta moverse 5 px. Dedo o pluma: mantener apretado ~0.4 s (si se mueve antes, es
 *   desplazar); el asa de la cola arrastra al momento.
 * - La copia que se lleva es un elemento propio, fijo a la ventana y por encima de todo; se mueve
 *   solo con `transform` (compositor). Con el dedo queda arriba del dedo para que se vea.
 * - Al levantar algo, los destinos válidos se iluminan y los que no, se apagan; al pasar encima,
 *   el destino dice si cabe y la copia lo escribe.
 * - Cerca de un borde, la página, el tablero (de lado) o la cola se desplazan solos.
 * - Al soltar, la copia se asienta sobre el destino (o vuelve) con una transición corta.
 *
 * - Desde el cajón «Por programar» (QY): en cuanto la copia sale del cajón, este se quita solo
 *   (`alLevantarDeCola`) para dejar libre el tablero; si no se soltó en ningún lado, vuelve.
 *
 * Marcas en el DOM que lee: `data-arrastre="cirugia:<id>|paciente:<id>"` (lo que se puede tomar),
 * `data-celda="fecha|sala|turno"`, `data-hueco="fecha|sala|turno|inicio"`, `data-dia="fecha"`,
 * `data-cola-lista="<cola>"` con renglones `data-fila-cola="<id>"`, `data-desplazable` y
 * `data-cola-scroll` (cajas que se desplazan solas) y `data-cajon` (el cajón de la cola).
 */

export type Origen = { tipo: "cirugia" | "paciente"; id: string };

export type Destino =
  | { tipo: "soltar"; objetivo: ObjetivoSoltar; el: HTMLElement; sub?: HTMLElement }
  | { tipo: "cola"; cola: string; ref: string | null; despues: boolean; fila: HTMLElement | null };

export interface Evaluacion {
  ok: boolean;
  mensaje: string;
}

export interface OpcionesArrastre {
  habilitado: boolean;
  copia: RefObject<HTMLDivElement | null>;
  /** Se toma algo: preparar la copia (contenido). */
  alIniciar: (o: Origen, el: HTMLElement) => void;
  evaluar: (o: Origen, objetivo: ObjetivoSoltar) => Evaluacion;
  alSoltar: (o: Origen, objetivo: ObjetivoSoltar) => void;
  /** Soltar mal: avisar (no cabe, sin turno…). */
  alRechazar: (o: Origen, e: Evaluacion) => void;
  alReacomodar: (cola: string, id: string, ref: string, despues: boolean) => void;
  alTerminar: () => void;
  /**
   * Un renglón de la cola salió del cajón que lo tiene (`data-cajon`): el cajón se quita para dejar
   * libre el tablero. Sin cajón, al levantarlo.
   */
  alLevantarDeCola?: () => void;
  /** Terminó el arrastre: `soltado` si quedó en un destino válido. */
  alFinalizar?: (o: Origen, soltado: boolean) => void;
}

const UMBRAL_RATON = 5;
const UMBRAL_DEDO = 8;
const PULSACION_MS = 400;

export function objetivoDe(
  el: Element | null,
): { objetivo: ObjetivoSoltar; el: HTMLElement; sub?: HTMLElement } | null {
  if (!el) return null;
  const h = el.closest<HTMLElement>("[data-hueco]");
  if (h) {
    const [fecha, salaId, turno, inicio] = h.dataset.hueco!.split("|");
    return {
      objetivo: {
        tipo: "hueco",
        fecha,
        salaId,
        turno: turno as TurnoQuirurgico,
        inicioMin: Number(inicio),
      },
      el: h.closest<HTMLElement>("[data-celda]") ?? h,
      sub: h,
    };
  }
  const c = el.closest<HTMLElement>("[data-celda]");
  if (c) {
    const [fecha, salaId, turno] = c.dataset.celda!.split("|");
    // Encima de otra cirugía de esa celda: quien mueve elige «Intercambiar» o «Recorrer» (E4B).
    const sobre = el.closest<HTMLElement>("[data-cirugia]");
    return {
      objetivo: {
        tipo: "turno",
        fecha,
        salaId,
        turno: turno as TurnoQuirurgico,
        ...(sobre && c.contains(sobre) && sobre.dataset.cirugia
          ? { sobre: sobre.dataset.cirugia }
          : {}),
      },
      el: c,
      sub: sobre && c.contains(sobre) ? sobre : undefined,
    };
  }
  const d = el.closest<HTMLElement>("[data-dia]");
  if (d && !(d as HTMLButtonElement).disabled)
    return { objetivo: { tipo: "dia", fecha: d.dataset.dia! }, el: d };
  return null;
}

function objetivoDeElemento(el: HTMLElement): ObjetivoSoltar | null {
  if (el.dataset.celda) {
    const [fecha, salaId, turno] = el.dataset.celda.split("|");
    return { tipo: "turno", fecha, salaId, turno: turno as TurnoQuirurgico };
  }
  if (el.dataset.dia) return { tipo: "dia", fecha: el.dataset.dia };
  return null;
}

export function useArrastre(op: OpcionesArrastre) {
  const ref = useRef(op);
  useEffect(() => {
    ref.current = op;
  });

  useEffect(() => {
    if (!op.habilitado) return;
    type Estado = {
      origen: Origen;
      el: HTMLElement;
      lista: HTMLElement | null;
      x: number;
      y: number;
      tipoPuntero: string;
      asa: boolean;
      activo: boolean;
      temporizador: number | null;
      ox: number;
      oy: number;
      lx: number;
      ly: number;
      cuadro: number;
      marcado: HTMLElement | null;
      insertar: HTMLElement | null;
      ultimo: Destino | null;
      /** El cajón de la cola de donde salió (si sigue adentro, se puede reacomodar). */
      cajon: HTMLElement | null;
      salio: boolean;
    };
    let e: Estado | null = null;
    /** Fin del último arrastre: el clic que el navegador genera al soltar no abre el detalle. */
    let finEn = 0;

    const copia = () => ref.current.copia.current;
    const estadoCopia = (texto: string, no: boolean) => {
      const c = copia();
      if (!c) return;
      c.toggleAttribute("data-no", no);
      const s = c.querySelector("[data-copia-estado]");
      if (s) s.textContent = texto;
    };
    const posicionar = (x: number, y: number) => {
      const c = copia();
      if (c && e)
        c.style.transform = `translate3d(${Math.round(x - e.ox)}px,${Math.round(y - e.oy)}px,0)`;
    };
    const limpiarMarca = () => {
      if (e?.marcado) e.marcado.removeAttribute("data-encima");
      if (e) e.marcado = null;
    };
    const limpiarInsertar = () => {
      if (e?.insertar) e.insertar.removeAttribute("data-insertar");
      if (e) e.insertar = null;
    };

    const pintarDestinos = () => {
      if (!e) return;
      const o = e.origen;
      document.querySelectorAll<HTMLElement>("[data-celda],[data-dia]").forEach((el) => {
        const obj = objetivoDeElemento(el);
        if (!obj) return;
        el.setAttribute("data-destino", ref.current.evaluar(o, obj).ok ? "ok" : "no");
      });
    };

    const destinoEn = (x: number, y: number): Destino | null => {
      if (!e) return null;
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      // Reacomodar dentro de la misma cola.
      if (e.lista && e.lista.isConnected && el.closest("[data-cola-lista]") === e.lista) {
        const filas = [...e.lista.querySelectorAll<HTMLElement>(":scope > [data-fila-cola]")];
        let fila: HTMLElement | null = null;
        let despues = false;
        for (const f of filas) {
          const b = f.getBoundingClientRect();
          if (y < b.top + b.height / 2) {
            fila = f;
            break;
          }
        }
        if (!fila && filas.length) {
          fila = filas[filas.length - 1];
          despues = true;
        }
        return {
          tipo: "cola",
          cola: e.lista.dataset.colaLista!,
          ref: fila?.dataset.filaCola ?? null,
          despues,
          fila,
        };
      }
      const t = objetivoDe(el);
      return t ? { tipo: "soltar", ...t } : null;
    };

    const salirDeCola = () => {
      if (!e || e.salio) return;
      e.salio = true;
      ref.current.alLevantarDeCola?.();
      // El tablero queda libre en el siguiente cuadro: entonces se pintan los destinos.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => (pintarDestinos(), e && mover(e.lx, e.ly))),
      );
    };

    const mover = (x: number, y: number) => {
      if (!e) return;
      e.lx = x;
      e.ly = y;
      posicionar(x, y);
      if (e.cajon && !e.salio) {
        const b = e.cajon.getBoundingClientRect();
        if (x < b.left || x > b.right || y < b.top || y > b.bottom) salirDeCola();
      }
      const d = destinoEn(x, y);
      e.ultimo = d;
      if (d?.tipo === "cola") {
        limpiarMarca();
        limpiarInsertar();
        if (d.fila) {
          d.fila.setAttribute("data-insertar", d.despues ? "despues" : "antes");
          e.insertar = d.fila;
        }
        estadoCopia("Reacomodar en la cola", false);
        return;
      }
      limpiarInsertar();
      if (!d) {
        limpiarMarca();
        estadoCopia(
          e.origen.tipo === "cirugia"
            ? "Suelta en un turno con espacio"
            : "Suelta en un turno o en un día",
          false,
        );
        return;
      }
      const ev = ref.current.evaluar(e.origen, d.objetivo);
      if (e.marcado !== d.el) limpiarMarca();
      d.el.setAttribute("data-encima", ev.ok ? "ok" : "no");
      e.marcado = d.el;
      estadoCopia(ev.mensaje, !ev.ok);
      document.body.classList.toggle("qx-no-cabe", !ev.ok);
    };

    const autoDesplazar = (x: number, y: number) => {
      let movio = false;
      const v = window.innerHeight;
      const E = 64;
      const sy = window.scrollY;
      if (y < E) window.scrollBy(0, -Math.ceil((E - y) / 4));
      else if (y > v - E) window.scrollBy(0, Math.ceil((y - (v - E)) / 4));
      if (window.scrollY !== sy) movio = true;
      document
        .querySelectorAll<HTMLElement>("[data-desplazable],[data-cola-scroll]")
        .forEach((el) => {
          const b = el.getBoundingClientRect();
          if (y < b.top - 24 || y > b.bottom + 24 || x < b.left - 48 || x > b.right + 48) return;
          const l0 = el.scrollLeft;
          const t0 = el.scrollTop;
          const fija =
            parseFloat(getComputedStyle(el.parentElement ?? el).getPropertyValue("--qx-fija")) || 0;
          const B = 56;
          if (el.scrollWidth > el.clientWidth + 1) {
            if (x < b.left + fija + B)
              el.scrollLeft -= Math.min(22, Math.ceil((b.left + fija + B - x) / 4));
            else if (x > b.right - B)
              el.scrollLeft += Math.min(22, Math.ceil((x - (b.right - B)) / 4));
          }
          if (el.scrollHeight > el.clientHeight + 1) {
            if (y < b.top + 40 && y > b.top - 24)
              el.scrollTop -= Math.min(18, Math.ceil((b.top + 40 - y) / 5));
            else if (y > b.bottom - 40)
              el.scrollTop += Math.min(18, Math.ceil((y - (b.bottom - 40)) / 5));
          }
          if (el.scrollLeft !== l0 || el.scrollTop !== t0) movio = true;
        });
      return movio;
    };

    const bucle = () => {
      if (!e?.activo) return;
      if (autoDesplazar(e.lx, e.ly)) mover(e.lx, e.ly);
      e.cuadro = requestAnimationFrame(bucle);
    };

    const iniciar = () => {
      if (!e) return;
      e.activo = true;
      const r = e.el.getBoundingClientRect();
      ref.current.alIniciar(e.origen, e.el);
      const c = copia();
      if (c) {
        const w = Math.round(
          Math.max(210, Math.min(e.origen.tipo === "cirugia" ? r.width + 24 : r.width - 28, 268)),
        );
        c.style.setProperty("--gw", `${w}px`);
        c.removeAttribute("data-asienta");
        c.style.opacity = "";
        c.hidden = false;
        const gh = c.offsetHeight || 96;
        e.ox = Math.max(16, Math.min(e.x - r.left, w - 16));
        e.oy = e.tipoPuntero === "mouse" ? Math.max(12, Math.min(e.y - r.top, gh - 12)) : gh - 10;
      }
      e.el.classList.add("qx-origen-arrastre");
      document.body.classList.add("qx-arrastrando");
      try {
        navigator.vibrate?.(8);
      } catch {
        /* sin vibración */
      }
      if (e.origen.tipo === "paciente" && e.lista && !e.cajon) salirDeCola();
      pintarDestinos();
      mover(e.x, e.y);
      e.cuadro = requestAnimationFrame(bucle);
    };

    const asentar = (destino: HTMLElement | null) => {
      const c = copia();
      if (!c) return;
      const ocultar = () => {
        c.hidden = true;
        c.removeAttribute("data-asienta");
        c.style.opacity = "";
        ref.current.alTerminar();
      };
      if (!destino || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ocultar();
        return;
      }
      const r = destino.getBoundingClientRect();
      const w = c.offsetWidth;
      const h = c.offsetHeight;
      const cx = r.left + Math.min(r.width, w) / 2;
      const cy = r.top + Math.min(r.height, h) / 2;
      c.setAttribute("data-asienta", "");
      c.style.transform = `translate3d(${Math.round(cx - w / 2)}px,${Math.round(cy - h / 2)}px,0)`;
      window.setTimeout(ocultar, 230);
    };

    const terminar = () => {
      limpiarMarca();
      limpiarInsertar();
      document.body.classList.remove("qx-arrastrando", "qx-no-cabe");
      document
        .querySelectorAll(".qx-origen-arrastre")
        .forEach((x) => x.classList.remove("qx-origen-arrastre"));
      document.querySelectorAll("[data-destino]").forEach((x) => x.removeAttribute("data-destino"));
      if (e) {
        if (e.temporizador !== null) window.clearTimeout(e.temporizador);
        cancelAnimationFrame(e.cuadro);
      }
      e = null;
    };

    const alBajar = (ev: PointerEvent) => {
      // Un toque nuevo es un gesto nuevo: su clic (p. ej. «Deshacer» del aviso que dejó el arrastre)
      // ya no es el que siguió al arrastre y no se traga.
      finEn = 0;
      if (ev.button > 0 || e) return;
      const t = ev.target as Element | null;
      if (!t || document.querySelector("dialog[open]") || t.closest(".qx-pop,[data-burbuja]"))
        return;
      const el = t.closest<HTMLElement>("[data-arrastre]");
      if (!el) return;
      const [tipo, ...resto] = el.dataset.arrastre!.split(":");
      const asa = !!t.closest("[data-asa]");
      e = {
        origen: { tipo: tipo as Origen["tipo"], id: resto.join(":") },
        el,
        lista: el.closest<HTMLElement>("[data-cola-lista]"),
        x: ev.clientX,
        y: ev.clientY,
        lx: ev.clientX,
        ly: ev.clientY,
        tipoPuntero: ev.pointerType,
        asa,
        activo: false,
        temporizador: null,
        ox: 0,
        oy: 0,
        cuadro: 0,
        marcado: null,
        insertar: null,
        ultimo: null,
        cajon: el.closest<HTMLElement>("[data-cajon]"),
        salio: false,
      };
      if (ev.pointerType !== "mouse" && !asa)
        e.temporizador = window.setTimeout(() => {
          if (e && !e.activo) iniciar();
        }, PULSACION_MS);
    };

    const alMover = (ev: PointerEvent) => {
      if (!e) return;
      if (!e.activo) {
        const dist = Math.hypot(ev.clientX - e.x, ev.clientY - e.y);
        if (e.tipoPuntero !== "mouse" && !e.asa) {
          if (dist > UMBRAL_DEDO) terminar(); // era desplazar
          return;
        }
        if (dist < UMBRAL_RATON) return;
        iniciar();
      }
      mover(ev.clientX, ev.clientY);
    };

    const alSubir = (ev: PointerEvent) => {
      if (!e) return;
      if (!e.activo) {
        terminar();
        return;
      }
      finEn = Date.now();
      const origen = e.origen;
      const d = destinoEn(ev.clientX, ev.clientY);
      const fuente = e.el;
      // Lo que se queda en un cajón oculto no tiene a dónde volver: la copia solo se desvanece.
      const regreso = fuente.isConnected && fuente.offsetParent && !e.salio ? fuente : null;
      if (d?.tipo === "cola") {
        asentar(d.fila);
        terminar();
        ref.current.alFinalizar?.(origen, true);
        if (d.ref && d.ref !== origen.id)
          ref.current.alReacomodar(d.cola, origen.id, d.ref, d.despues);
        return;
      }
      if (d) {
        const ev2 = ref.current.evaluar(origen, d.objetivo);
        if (ev2.ok) {
          asentar(d.sub ?? d.el);
          terminar();
          ref.current.alFinalizar?.(origen, true);
          window.setTimeout(() => ref.current.alSoltar(origen, d.objetivo), 180);
          return;
        }
        asentar(regreso);
        terminar();
        ref.current.alFinalizar?.(origen, false);
        ref.current.alRechazar(origen, ev2);
        return;
      }
      asentar(regreso);
      terminar();
      ref.current.alFinalizar?.(origen, false);
    };

    const alCancelar = () => {
      if (!e) return;
      const activo = e.activo;
      const origen = e.origen;
      terminar();
      if (activo) {
        asentar(null);
        ref.current.alFinalizar?.(origen, false);
      }
    };

    const alClic = (ev: MouseEvent) => {
      // El clic que sigue a un arrastre (sin otro toque en medio) no abre el detalle.
      if (Date.now() - finEn < 350) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };
    const alTocarMover = (ev: TouchEvent) => {
      if (e && (e.activo || e.asa)) ev.preventDefault();
    };
    const alMenu = (ev: Event) => {
      if (e) ev.preventDefault();
    };

    document.addEventListener("pointerdown", alBajar, true);
    document.addEventListener("pointermove", alMover);
    document.addEventListener("pointerup", alSubir);
    document.addEventListener("pointercancel", alCancelar);
    document.addEventListener("click", alClic, true);
    document.addEventListener("touchmove", alTocarMover, { passive: false });
    document.addEventListener("contextmenu", alMenu);
    return () => {
      terminar();
      document.removeEventListener("pointerdown", alBajar, true);
      document.removeEventListener("pointermove", alMover);
      document.removeEventListener("pointerup", alSubir);
      document.removeEventListener("pointercancel", alCancelar);
      document.removeEventListener("click", alClic, true);
      document.removeEventListener("touchmove", alTocarMover);
      document.removeEventListener("contextmenu", alMenu);
    };
  }, [op.habilitado]);
}

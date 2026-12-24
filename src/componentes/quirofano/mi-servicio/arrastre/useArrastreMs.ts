"use client";

/**
 * Arrastre de «Mi servicio» (S1b), con eventos de puntero y sin librería (motor adaptado de
 * `quirofano/arrastre.ts` a espacios):
 *  - Ratón: basta moverse 5 px. Dedo o pluma: pulsación larga de 350 ms (si se mueve antes, es
 *    desplazar); un toque abre la ficha o toma de la cola como siempre.
 *  - La copia (`CapaArrastre`) va fija a la ventana, por encima de todo, y se mueve solo con
 *    `transform`, respetando dónde se tomó; con el dedo queda arriba del dedo.
 *  - Al levantar algo, la pantalla pinta los destinos (válidos en verde, los demás con su motivo);
 *    al pasar encima, la copia dice si cabe y a qué hora quedaría.
 *  - Cerca del borde del calendario o de la cola, se desplazan solos (la página nunca de lado).
 *  - Escape cancela. Al soltar, la copia se asienta sobre el destino (o se desvanece).
 *
 * Marcas que lee en el DOM: `data-ms-arrastrable="cola:<ref>|chip:<programación>"` (lo que se toma),
 * `data-ms-soltar="espacio|<clave>" | "completo|<clave>" | "orden|<clave>|<programación>"`
 * (destinos), `cola|<pestaña>|<ref>` (acomodar la cola), `data-ms-desplaza` (cajas que se desplazan
 * solas) y `data-ms-cajon` (el cajón de la cola: se pliega solo al levantar algo, salvo con
 * `data-ms-acomodar`), `data-ms-asa="cola:<ref>"` (el asa de un renglón: se levanta sin esperar y
 * acomoda la cola sin cerrar la hoja; al salir por arriba, la hoja se quita y sigue al calendario) y
 * `data-ms-sobrevolar="<clave>"` (quedarse encima con algo levantado: un día de la tira, una semana).
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { ColaAcomodable } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { avisarSoltado } from "@/lib/navegacion/momento-seguro";
import { avanceDeOrilla } from "./orilla";

/** Qué se arrastra: una cirugía de la cola (ref) o un chip ya programado. */
export type OrigenArrastreMs =
  { tipo: "cola"; refId: string } | { tipo: "chip"; programacionId: string };

/** A dónde se suelta: un «+», la pastilla «Turno completo» o el lugar de otro chip del turno. */
export type DestinoArrastreMs =
  | { tipo: "espacio"; clave: string }
  | { tipo: "completo"; clave: string }
  | { tipo: "orden"; clave: string; programacionId: string }
  /** Otro renglón de la cola: acomodarla a mano (antes o después de él). */
  | { tipo: "cola"; cola: ColaAcomodable; refId: string; despues: boolean };

export interface EvaluacionMs {
  ok: boolean;
  mensaje: string;
}

export interface OpcionesArrastreMs {
  habilitado: boolean;
  copia: RefObject<HTMLDivElement | null>;
  /** Se tomó algo: la pantalla calcula y pinta sus destinos. */
  alIniciar: (o: OrigenArrastreMs) => void;
  evaluar: (o: OrigenArrastreMs, d: DestinoArrastreMs) => EvaluacionMs;
  alSoltar: (o: OrigenArrastreMs, d: DestinoArrastreMs) => void;
  /** Se soltó donde no se puede: el motivo. */
  alRechazar: (o: OrigenArrastreMs, e: EvaluacionMs) => void;
  /** Terminó (soltado o no): la pantalla quita los destinos. */
  alTerminar: () => void;
  /** Se quedó encima de un `data-ms-sobrevolar` (abrir ese día o esa semana sin soltar). */
  alSobrevolar?: (clave: string) => void;
  /** Se levantó algo del cajón de la cola: se pliega para dejar libre el calendario. */
  alSalirDeCajon?: () => void;
}

export interface ArrastreMs {
  activo: OrigenArrastreMs | null;
}

const UMBRAL_RATON = 5;
const UMBRAL_DEDO = 8;
export const PULSACION_MS = 350;
/** El asa no espera: ahí el dedo solo sirve para arrastrar. */
const PULSACION_ASA_MS = 120;
/** Lo que hay que quedarse encima de un día para abrirlo. */
export const SOBREVOLAR_MS = 480;
/** Si sigue encima de una flecha: con calma, para no pasarse de semana. */
const REPETIR_MS = 1200;

export function origenDe(valor: string): OrigenArrastreMs | null {
  const [tipo, id] = valor.split(":");
  if (!id) return null;
  if (tipo === "cola") return { tipo: "cola", refId: id };
  if (tipo === "chip") return { tipo: "chip", programacionId: id };
  return null;
}

export function destinoDe(valor: string): DestinoArrastreMs | null {
  const [tipo, ...resto] = valor.split("|");
  if (tipo === "espacio" && resto.length === 4) return { tipo, clave: resto.join("|") };
  if (tipo === "completo" && resto.length === 4) return { tipo, clave: resto.join("|") };
  if (tipo === "orden" && resto.length === 5)
    return { tipo, clave: resto.slice(0, 4).join("|"), programacionId: resto[4] };
  if (tipo === "cola" && resto.length === 2 && (resto[0] === "piso" || resto[0] === "externa"))
    return { tipo, cola: resto[0], refId: resto[1], despues: false };
  return null;
}

/** La caja con desplazamiento vertical que contiene a `el` dentro de su hoja (null si no hay). */
function cajaQueDesplaza(el: HTMLElement): HTMLElement | null {
  if (!el.closest("dialog")) return null;
  for (let x = el.parentElement; x && x.tagName !== "DIALOG"; x = x.parentElement)
    if (x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY))
      return x;
  return null;
}

export function useArrastreMs(op: OpcionesArrastreMs): ArrastreMs {
  const ref = useRef(op);
  useEffect(() => {
    ref.current = op;
  });
  const [activo, setActivo] = useState<OrigenArrastreMs | null>(null);

  useEffect(() => {
    if (!op.habilitado) return;
    type Estado = {
      origen: OrigenArrastreMs;
      el: HTMLElement;
      x: number;
      y: number;
      lx: number;
      ly: number;
      puntero: string;
      activo: boolean;
      temporizador: number | null;
      ox: number;
      oy: number;
      cuadro: number;
      /** Cuándo fue el cuadro anterior (null: aún no hay). */
      cuadroEn: number | null;
      marcado: HTMLElement | null;
      cajon: HTMLElement | null;
      salio: boolean;
      asa: boolean;
      sobre: HTMLElement | null;
      sobreClave: string | null;
      sobreEn: number | null;
    };
    let e: Estado | null = null;
    let finEn = 0;
    /** Se canceló con Escape sin soltar aún: el clic de al soltar no debe abrir la ficha. */
    let cancelado = false;

    const copia = () => ref.current.copia.current;
    const estadoCopia = (texto: string, no: boolean) => {
      const c = copia();
      if (!c) return;
      c.toggleAttribute("data-no", no);
      const s = c.querySelector("[data-ms-fantasma-estado]");
      if (s) s.textContent = texto;
    };
    const posicionar = (x: number, y: number) => {
      const c = copia();
      if (!c || !e) return;
      // Nunca se sale de lado: lo que dice (si cabe, por qué no) se lee completo junto al borde.
      const tope = Math.max(6, window.innerWidth - c.offsetWidth - 6);
      const izquierda = Math.min(tope, Math.max(6, x - e.ox));
      c.style.transform = `translate3d(${Math.round(izquierda)}px,${Math.round(y - e.oy)}px,0)`;
    };
    const limpiarMarca = () => {
      e?.marcado?.removeAttribute("data-ms-encima");
      e?.marcado?.removeAttribute("data-ms-lado");
      if (e) e.marcado = null;
    };
    const dejarSobre = () => {
      if (!e) return;
      if (e.sobreEn !== null) window.clearTimeout(e.sobreEn);
      e.sobre?.removeAttribute("data-ms-sobre");
      e.sobre = null;
      e.sobreClave = null;
      e.sobreEn = null;
    };
    /** ¿Está sobre un día (o una semana)? Tras quedarse, avisa; si sigue ahí, avisa otra vez. */
    const sobrevolar = (x: number, y: number): boolean => {
      if (!e || !ref.current.alSobrevolar) return false;
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-ms-sobrevolar]");
      const clave = el?.dataset.msSobrevolar ?? null;
      if (!el || !clave) {
        dejarSobre();
        return false;
      }
      if (clave !== e.sobreClave) {
        dejarSobre();
        e.sobreClave = clave;
        const esperar = (ms: number) => {
          if (!e) return;
          e.sobreEn = window.setTimeout(() => {
            if (!e?.activo || e.sobreClave !== clave) return;
            ref.current.alSobrevolar?.(clave);
            try {
              navigator.vibrate?.(6);
            } catch {
              /* sin vibración */
            }
            if (clave.startsWith("paso|")) esperar(REPETIR_MS);
          }, ms);
        };
        esperar(SOBREVOLAR_MS);
      }
      if (e.sobre !== el) {
        e.sobre?.removeAttribute("data-ms-sobre");
        el.setAttribute("data-ms-sobre", "");
        e.sobre = el;
      }
      limpiarMarca();
      estadoCopia(el.dataset.msSobrevolarTexto ?? "", false);
      return true;
    };
    const destinoEn = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-ms-soltar]");
      if (!el) return null;
      const d = destinoDe(el.dataset.msSoltar ?? "");
      if (d?.tipo === "cola") {
        const b = el.getBoundingClientRect();
        d.despues = y > b.top + b.height / 2;
      }
      return d ? { d, el } : null;
    };

    /** La cola se está acomodando: el cajón (o la hoja) se queda abierto. */
    const acomoda = () => !!e && (e.asa || !!e.cajon?.hasAttribute("data-ms-acomodar"));
    const salirDeCajon = () => {
      if (!e || e.salio) return;
      e.salio = true;
      ref.current.alSalirDeCajon?.();
    };

    const mover = (x: number, y: number) => {
      if (!e) return;
      e.lx = x;
      e.ly = y;
      posicionar(x, y);
      // Con el asa se acomoda dentro de la hoja; al salir por arriba, se va al calendario.
      if (e.asa) {
        const hoja = e.cajon?.closest<HTMLElement>("[data-elevado]");
        if (hoja && y < hoja.getBoundingClientRect().top - 4) {
          e.asa = false;
          salirDeCajon();
        }
      }
      if (sobrevolar(x, y)) return;
      const h = destinoEn(x, y);
      if (!h) {
        limpiarMarca();
        estadoCopia("Suelta en un lugar resaltado", false);
        return;
      }
      const ev = ref.current.evaluar(e.origen, h.d);
      if (e.marcado !== h.el) limpiarMarca();
      h.el.setAttribute("data-ms-encima", ev.ok ? "ok" : "no");
      if (h.d.tipo === "cola") h.el.setAttribute("data-ms-lado", h.d.despues ? "despues" : "antes");
      e.marcado = h.el;
      estadoCopia(ev.mensaje, !ev.ok);
    };

    /** Lo que sobró del último cuadro en cada caja (menos de un píxel). */
    const restos = {
      scrollLeft: new WeakMap<Element, number>(),
      scrollTop: new WeakMap<Element, number>(),
    };
    /** Avanza una caja `v` píxeles por cada cuadro de 60 Hz que haya pasado. */
    const avanzar = (
      el: HTMLElement,
      eje: "scrollLeft" | "scrollTop",
      v: number,
      pasaron: number,
    ) => {
      const a = avanceDeOrilla(v, pasaron, restos[eje].get(el) ?? 0);
      restos[eje].set(el, a.resto);
      if (a.px) el[eje] += a.px;
    };
    const autoDesplazar = (x: number, y: number, pasaron: number) => {
      let movio = false;
      document.querySelectorAll<HTMLElement>("[data-ms-desplaza]").forEach((el) => {
        const b = el.getBoundingClientRect();
        if (y < b.top - 24 || y > b.bottom + 24 || x < b.left - 48 || x > b.right + 48) return;
        const l0 = el.scrollLeft;
        const t0 = el.scrollTop;
        const fija = parseFloat(getComputedStyle(el).getPropertyValue("--ms-fija")) || 0;
        const B = 56;
        let vx = 0;
        let vy = 0;
        if (el.scrollWidth > el.clientWidth + 1) {
          if (x < b.left + fija + B) vx = -Math.min(22, Math.ceil((b.left + fija + B - x) / 4));
          else if (x > b.right - B) vx = Math.min(22, Math.ceil((x - (b.right - B)) / 4));
        }
        if (el.scrollHeight > el.clientHeight + 1) {
          if (y < b.top + 48 && y > b.top - 24) vy = -Math.min(18, Math.ceil((b.top + 48 - y) / 5));
          else if (y > b.bottom - 40) vy = Math.min(18, Math.ceil((y - (b.bottom - 40)) / 5));
        }
        avanzar(el, "scrollLeft", vx, pasaron);
        avanzar(el, "scrollTop", vy, pasaron);
        if (el.scrollLeft !== l0 || el.scrollTop !== t0) movio = true;
      });
      // Acomodando la cola en una hoja: la hoja se desplaza al llegar a su borde.
      const hoja = acomoda() ? cajaQueDesplaza(e!.el) : null;
      if (hoja) {
        const b = hoja.getBoundingClientRect();
        const t0 = hoja.scrollTop;
        const v = y < b.top + 36 ? -8 : y > b.bottom - 36 ? 8 : 0;
        avanzar(hoja, "scrollTop", v, pasaron);
        if (hoja.scrollTop !== t0) movio = true;
      }
      return movio;
    };

    const bucle = (ahora: number) => {
      if (!e?.activo) return;
      const pasaron = e.cuadroEn === null ? 0 : ahora - e.cuadroEn;
      e.cuadroEn = ahora;
      // Sobre un día o una flecha no se desplaza: ya se está eligiendo a dónde ir.
      if (!e.sobre && autoDesplazar(e.lx, e.ly, pasaron)) mover(e.lx, e.ly);
      e.cuadro = requestAnimationFrame(bucle);
    };

    const iniciar = () => {
      if (!e) return;
      e.activo = true;
      const r = e.el.getBoundingClientRect();
      const origen = e.origen;
      ref.current.alIniciar(origen);
      setActivo(origen);
      const c = copia();
      if (c) {
        c.removeAttribute("data-asienta");
        c.hidden = false;
        // Sobre una hoja modal, la copia sube a la capa de arriba para que se vea.
        if (e.el.closest("dialog") && acomoda()) {
          c.popover = "manual";
          c.showPopover?.();
        }
        const w = c.offsetWidth || 220;
        const gh = c.offsetHeight || 72;
        e.ox = Math.max(14, Math.min(e.x - r.left, w - 14));
        e.oy = e.puntero === "mouse" ? Math.max(10, Math.min(e.y - r.top, gh - 10)) : gh + 14;
      }
      e.el.setAttribute("data-ms-origen", "");
      // Si la pantalla cambia de día a medio arrastre, lo tomado sale del DOM y sus toques ya no
      // llegan al documento: se frena el desplazamiento desde el propio elemento.
      e.el.addEventListener("touchmove", alTocarMover, { passive: false });
      document.body.setAttribute("data-ms-arrastrando", "");
      try {
        navigator.vibrate?.(8);
      } catch {
        /* sin vibración */
      }
      // El cajón (o la hoja) de la cola se quita de en medio al levantar: lo que tapaba también es destino.
      if (e.cajon && !acomoda()) salirDeCajon();
      mover(e.x, e.y);
      e.cuadro = requestAnimationFrame(bucle);
    };

    const asentar = (destino: HTMLElement | null) => {
      const c = copia();
      if (!c) return;
      const ocultar = () => {
        if (c.popover) c.popover = null;
        c.hidden = true;
        c.removeAttribute("data-asienta");
      };
      if (!destino || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ocultar();
        return;
      }
      const r = destino.getBoundingClientRect();
      const w = c.offsetWidth;
      const h = c.offsetHeight;
      c.setAttribute("data-asienta", "");
      c.style.transform = `translate3d(${Math.round(r.left + r.width / 2 - w / 2)}px,${Math.round(r.top + r.height / 2 - h / 2)}px,0)`;
      window.setTimeout(ocultar, 220);
    };

    const terminar = () => {
      limpiarMarca();
      dejarSobre();
      document.body.removeAttribute("data-ms-arrastrando");
      document
        .querySelectorAll("[data-ms-origen]")
        .forEach((x) => x.removeAttribute("data-ms-origen"));
      const fueActivo = !!e?.activo;
      if (e) {
        if (e.temporizador !== null) window.clearTimeout(e.temporizador);
        cancelAnimationFrame(e.cuadro);
        e.el.removeEventListener("touchmove", alTocarMover);
      }
      e = null;
      if (fueActivo) {
        setActivo(null);
        ref.current.alTerminar();
        // Lo que esperaba a que se soltara (datos de otros, versión nueva) se hace ya.
        avisarSoltado();
      }
    };

    const alBajar = (ev: PointerEvent) => {
      finEn = 0;
      cancelado = false;
      if (ev.button > 0 || e) return;
      const t = ev.target as Element | null;
      const asa = t?.closest<HTMLElement>("[data-ms-asa]") ?? null;
      const el = asa ?? t?.closest<HTMLElement>("[data-ms-arrastrable]");
      if (!t || !el) return;
      // Con una hoja abierta solo se toma de la cola que vive en ella (`data-ms-cajon`).
      if (document.querySelector("dialog[open]") && !el.closest("dialog [data-ms-cajon]")) return;
      const origen = origenDe((asa ? el.dataset.msAsa : el.dataset.msArrastrable) ?? "");
      if (!origen) return;
      e = {
        origen,
        el,
        x: ev.clientX,
        y: ev.clientY,
        lx: ev.clientX,
        ly: ev.clientY,
        puntero: ev.pointerType,
        activo: false,
        temporizador: null,
        ox: 0,
        oy: 0,
        cuadro: 0,
        cuadroEn: null,
        marcado: null,
        cajon: el.closest<HTMLElement>("[data-ms-cajon]"),
        salio: false,
        asa: !!asa,
        sobre: null,
        sobreClave: null,
        sobreEn: null,
      };
      if (ev.pointerType !== "mouse")
        e.temporizador = window.setTimeout(
          () => {
            if (e && !e.activo) iniciar();
          },
          asa ? PULSACION_ASA_MS : PULSACION_MS,
        );
    };

    const alMover = (ev: PointerEvent) => {
      if (!e) return;
      if (!e.activo) {
        const dist = Math.hypot(ev.clientX - e.x, ev.clientY - e.y);
        if (e.puntero !== "mouse") {
          if (dist <= UMBRAL_DEDO) return;
          if (!e.asa) {
            terminar(); // era desplazar
            return;
          }
        }
        if (e.puntero === "mouse" && dist < UMBRAL_RATON) return;
        iniciar();
      }
      mover(ev.clientX, ev.clientY);
    };

    const alSubir = (ev: PointerEvent) => {
      if (!e) {
        if (cancelado) finEn = Date.now();
        cancelado = false;
        return;
      }
      if (!e.activo) {
        terminar();
        return;
      }
      finEn = Date.now();
      const origen = e.origen;
      const h = destinoEn(ev.clientX, ev.clientY);
      if (h) {
        const r = ref.current.evaluar(origen, h.d);
        if (r.ok) {
          asentar(h.el);
          terminar();
          ref.current.alSoltar(origen, h.d);
          return;
        }
        asentar(null);
        terminar();
        ref.current.alRechazar(origen, r);
        return;
      }
      asentar(null);
      terminar();
    };

    const alCancelar = () => {
      if (!e) return;
      asentar(null);
      terminar();
    };
    const alTecla = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && e?.activo) {
        ev.preventDefault();
        alCancelar();
        cancelado = true;
      }
    };
    const alClic = (ev: MouseEvent) => {
      // El clic que sigue a un arrastre no abre la ficha.
      if (Date.now() - finEn < 350) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };
    function alTocarMover(ev: TouchEvent) {
      if (e?.activo && ev.cancelable) ev.preventDefault();
    }
    const alMenu = (ev: Event) => {
      if (e) ev.preventDefault();
    };

    document.addEventListener("pointerdown", alBajar, true);
    document.addEventListener("pointermove", alMover);
    document.addEventListener("pointerup", alSubir);
    document.addEventListener("pointercancel", alCancelar);
    document.addEventListener("keydown", alTecla);
    document.addEventListener("click", alClic, true);
    document.addEventListener("touchmove", alTocarMover, { passive: false });
    document.addEventListener("contextmenu", alMenu);
    return () => {
      terminar();
      document.removeEventListener("pointerdown", alBajar, true);
      document.removeEventListener("pointermove", alMover);
      document.removeEventListener("pointerup", alSubir);
      document.removeEventListener("pointercancel", alCancelar);
      document.removeEventListener("keydown", alTecla);
      document.removeEventListener("click", alClic, true);
      document.removeEventListener("touchmove", alTocarMover);
      document.removeEventListener("contextmenu", alMenu);
    };
  }, [op.habilitado]);

  return { activo };
}

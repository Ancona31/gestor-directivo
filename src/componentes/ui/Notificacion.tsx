"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { elastico, proyectar, RESORTES, prefiereMenosMovimiento } from "./resorte";
import { ResorteCompositor } from "./resorte-compositor";
import { sinSegundoToque } from "./segundo-toque";

export interface PropsNotificacion {
  visible: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  mensaje?: ReactNode;
  /** De qué paciente es. Va en su propio renglón y siempre se lee completo; el mensaje cede. */
  deQuien?: string;
  icono?: NombreIcono;
  /** Color del ícono. */
  tono?: "acento" | "verde" | "naranja" | "rojo";
  /** Milisegundos antes de irse sola (0 = no se va sola). */
  duracion?: number;
  /**
   * pantalla: fija arriba de la ventana · contenedor: arriba del contenedor posicionado más
   * cercano · abajo: sobre el borde inferior del contenedor posicionado más cercano (encima de
   * la barra de acciones de una pantalla completa, sin tapar sus botones); entra desde abajo y se
   * desliza hacia abajo para cerrarla.
   */
  posicion?: "pantalla" | "contenedor" | "abajo";
  /** Botón a la derecha (p. ej. "Deshacer"). Al elegirlo también se cierra. */
  accion?: { etiqueta: string; alElegir: () => void };
  /**
   * Segundo botón, redondo y con ícono, antes de `accion` (p. ej. "Tomar foto" junto a
   * "Deshacer"). Se elige en el mismo toque del gesto (puede abrir la cámara). También cierra. Pueden
   * ser varios; si no caben en un renglón, bajan.
   */
  accionIcono?: AccionConIcono | readonly AccionConIcono[];
  /**
   * Varias salidas con su texto («No se imprimió», «Dejar pendiente»), en su propio renglón y del mismo
   * peso. En lugar de `accion` y `accionIcono`. También cierran.
   */
  acciones?: readonly { etiqueta: string; icono?: NombreIcono; alElegir: () => void }[];
  /**
   * El tiempo cuenta desde que la persona vuelve a la página (mueve, toca o teclea): con el diálogo de
   * impresión encima, en Safari y Firefox el aviso se iba sin que nadie lo viera.
   */
  desdeQueVuelve?: boolean;
}

interface AccionConIcono {
  etiqueta: string;
  icono: NombreIcono;
  texto?: string;
  alElegir: () => void;
}

/** Lo que dice que la persona ya está otra vez en la página. */
const VUELVE = ["pointermove", "pointerdown", "keydown", "touchstart"] as const;

const tonos = {
  acento: "bg-sistema-azul",
  verde: "bg-sistema-verde",
  naranja: "bg-sistema-naranja",
  rojo: "bg-sistema-rojo",
} as const;

/** Recorrido del arrastre que equivale a cerrar del todo (px), como la maqueta. */
const RECORRIDO = 70;

/** Hacia dónde se va: −1 arriba (entra bajando), 1 abajo (entra subiendo; `posicion="abajo"`). */
const ladoDe = (el: HTMLElement) => (el.dataset.abajo === undefined ? -1 : 1);

/**
 * Notificación tipo banner, 6B "fundido sutil": aparece difuminada en su sitio
 * (baja 26 px, crece de 0.9 a 1, se enfoca de 8 px a 0) con un resorte crítico
 * de 0.32 s, sin rebote, y se va por el mismo camino. Se cierra sola, al
 * tocarla, con Escape o deslizándola hacia su borde (arriba; abajo con `posicion="abajo"`),
 * con inercia.
 */
export function Notificacion({
  visible,
  alCerrar,
  titulo,
  mensaje,
  deQuien,
  icono = "campana",
  tono = "acento",
  duracion = 4000,
  posicion = "pantalla",
  accion,
  accionIcono,
  acciones,
  desdeQueVuelve = false,
}: PropsNotificacion) {
  const [montada, setMontada] = useState(visible);
  const lado = posicion === "abajo" ? 1 : -1;
  const ref = useRef<HTMLDivElement>(null);
  const resorte = useRef<ResorteCompositor | null>(null);
  const gesto = useRef<{ y0: number; p0: number; muestras: { valor: number; t: number }[] } | null>(
    null,
  );

  if (visible && !montada) setMontada(true);

  // En el compositor, solo transform y opacidad (antes llevaba además un blur() animado, que
  // obliga a desenfocar de nuevo en cada cuadro y no corre en el compositor). El dedo lo sigue
  // con fijar().
  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.banner,
      () => {
        const el = ref.current;
        return el
          ? [
              {
                el,
                estilo: (p: number) => ({
                  opacity: Math.min(1, Math.max(0, p)).toFixed(4),
                  transform: prefiereMenosMovimiento()
                    ? "translate3d(-50%, 0, 0)"
                    : `translate3d(-50%, ${((1 - p) * 26 * ladoDe(el)).toFixed(2)}px, 0) scale(${(0.9 + 0.1 * p).toFixed(4)})`,
                }),
              },
            ]
          : [];
      },
      (p) => {
        if (ref.current)
          ref.current.style.visibility =
            p < 0.002 && resorte.current?.destino === 0 ? "hidden" : "visible";
      },
    ));

  // Fija a la ventana: en la capa superior, para quedar sobre las barras del layout, que están fuera
  // de la capa de la pantalla que la muestra.
  useLayoutEffect(() => {
    const el = ref.current;
    if (montada && posicion === "pantalla" && el && !el.matches(":popover-open"))
      el.showPopover?.();
  }, [montada, posicion]);

  useEffect(() => {
    if (!ref.current) return;
    const r = obtener();
    if (visible) {
      r.ir(1, RESORTES.banner);
      if (duracion > 0) {
        let t = 0;
        const contar = () => {
          soltar();
          t = window.setTimeout(alCerrar, duracion);
        };
        const soltar = () => VUELVE.forEach((x) => window.removeEventListener(x, contar, true));
        if (desdeQueVuelve) VUELVE.forEach((x) => window.addEventListener(x, contar, true));
        else contar();
        return () => {
          soltar();
          window.clearTimeout(t);
        };
      }
    } else if (montada) {
      r.ir(0, {
        amortiguacion: 1,
        respuesta: RESORTES.banner.respuesta * 0.85,
        alReposo: () => setMontada(false),
      });
    }
  }, [visible, montada, duracion, alCerrar, desdeQueVuelve]);

  useEffect(() => () => resorte.current?.detener(), []);

  if (!montada) return null;
  const iconos = [accionIcono ?? []].flat();
  return (
    <div
      ref={ref}
      role="status"
      popover={posicion === "pantalla" ? "manual" : undefined}
      data-abajo={posicion === "abajo" ? "" : undefined}
      aria-live="polite"
      tabIndex={0}
      onClick={alCerrar}
      onKeyDown={(e) => e.key === "Escape" && alCerrar()}
      onPointerDown={(e) => {
        gesto.current = { y0: e.clientY, p0: obtener().x, muestras: [] };
      }}
      onPointerMove={(e) => {
        const g = gesto.current;
        if (!g) return;
        const dy = e.clientY - g.y0;
        if (Math.abs(dy) < 5 && !obtener().moviendo && g.muestras.length === 0) return;
        if (g.muestras.length === 0) e.currentTarget.setPointerCapture(e.pointerId);
        g.muestras.push({ valor: e.clientY, t: performance.now() });
        let p = g.p0 - (lado * dy) / RECORRIDO;
        if (p > 1) p = 1 + elastico(p - 1, 1, 0.12);
        obtener().fijar(p);
      }}
      onPointerUp={(e) => {
        const g = gesto.current;
        gesto.current = null;
        if (!g || g.muestras.length === 0) return;
        e.preventDefault();
        const tragar = (ev: MouseEvent) => ev.stopPropagation();
        document.addEventListener("click", tragar, { capture: true, once: true });
        window.setTimeout(
          () => document.removeEventListener("click", tragar, { capture: true }),
          60,
        );
        const ultimas = g.muestras.slice(-4);
        const dt = (ultimas[ultimas.length - 1].t - ultimas[0].t) / 1000;
        const vy = dt > 0 ? (ultimas[ultimas.length - 1].valor - ultimas[0].valor) / dt : 0;
        // Velocidad hacia el centro de la pantalla (positiva) o hacia su borde (negativa).
        const v = -lado * vy;
        const r = obtener();
        if (r.x + proyectar(v, 0.99) / RECORRIDO < 0.6) {
          r.impulsar(v / RECORRIDO);
          alCerrar();
        } else r.ir(1, { ...RESORTES.banner, velocidad: v / RECORRIDO });
      }}
      style={{
        transform: `translate3d(-50%, ${26 * lado}px, 0)`,
        opacity: 0,
        visibility: "hidden",
      }}
      className={clases(
        "vidrio vidrio-barra esquina-continua left-1/2 z-50 flex w-[min(24rem,calc(100%-1.5rem))] cursor-pointer touch-none flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[1.6rem] px-3.5 py-3 will-change-[transform,opacity]",
        posicion === "pantalla"
          ? "fixed top-[max(0.5rem,var(--zona-superior))] right-auto bottom-auto m-0 overflow-visible"
          : posicion === "abajo"
            ? "absolute bottom-2"
            : "absolute top-2",
      )}
    >
      <span
        className={clases(
          "flex size-9 shrink-0 items-center justify-center rounded-[10px] text-white",
          tonos[tono],
        )}
      >
        <Icono nombre={icono} tamano={20} grosor={2.2} />
      </span>
      {/* Con letra grande o dos botones, el texto se queda con el renglón y los botones pasan abajo. */}
      <span className="flex min-w-0 flex-[1_1_min(9rem,calc(100%-3rem))] flex-col">
        <span className="text-subencabezado font-semibold text-texto texto-sobre-vidrio">
          {titulo}
        </span>
        {mensaje || deQuien ? (
          <span className="text-subencabezado wrap-anywhere text-texto-secundario" data-mensaje="">
            {/* Una advertencia se lee entera: solo el mensaje corriente se corta para dejar ver de quién es. */}
            {mensaje ? (
              <span className={clases(deQuien && tono !== "naranja" && "line-clamp-2")}>
                {mensaje}
              </span>
            ) : null}
            {mensaje && deQuien ? <span className="sr-only"> · </span> : null}
            {deQuien ? (
              <span className="block font-medium text-texto" data-de-quien="">
                {deQuien}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      {acciones?.length ? (
        <span className="flex w-full flex-wrap justify-end gap-2" data-acciones="">
          {acciones.map((a) => (
            <button
              key={a.etiqueta}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                // Primero se cierra: lo que se elige puede dar otro aviso en el mismo toque.
                alCerrar();
                a.alElegir();
              }}
              className="boton-resorte relative inline-flex min-h-9 grow items-center justify-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
            >
              {a.icono ? <Icono nombre={a.icono} tamano={17} grosor={2.2} /> : null}
              {a.etiqueta}
            </button>
          ))}
        </span>
      ) : accion || iconos.length ? (
        <span className="ml-auto flex max-w-full flex-wrap justify-end gap-2 self-center">
          {iconos.map((x) => (
            <button
              key={x.etiqueta}
              type="button"
              aria-label={x.etiqueta}
              title={x.etiqueta}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                sinSegundoToque(e);
                x.alElegir();
                alCerrar();
              }}
              className={clases(
                "boton-resorte relative inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-acento-suave text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']",
                x.texto ? "px-3" : "w-9",
              )}
            >
              <Icono nombre={x.icono} tamano={17} grosor={2.2} />
              {x.texto ? <span aria-hidden="true">{x.texto}</span> : null}
            </button>
          ))}
          {accion ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                sinSegundoToque(e);
                accion.alElegir();
                alCerrar();
              }}
              className="boton-resorte relative inline-flex min-h-9 shrink-0 items-center rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
            >
              {accion.etiqueta}
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

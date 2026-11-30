"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { elastico, proyectar, Resorte, RESORTES, prefiereMenosMovimiento } from "./resorte";

export interface PropsNotificacion {
  visible: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  mensaje?: ReactNode;
  icono?: NombreIcono;
  /** Color del ícono. */
  tono?: "acento" | "verde" | "naranja" | "rojo";
  /** Milisegundos antes de irse sola (0 = no se va sola). */
  duracion?: number;
  /** pantalla: fija arriba de la ventana · contenedor: arriba del contenedor posicionado más cercano. */
  posicion?: "pantalla" | "contenedor";
  /** Botón a la derecha (p. ej. "Deshacer"). Al elegirlo también se cierra. */
  accion?: { etiqueta: string; alElegir: () => void };
  /**
   * Segundo botón, redondo y con ícono, antes de `accion` (p. ej. "Tomar foto" junto a
   * "Deshacer"). Se elige en el mismo toque del gesto (puede abrir la cámara). También cierra.
   */
  accionIcono?: { etiqueta: string; icono: NombreIcono; texto?: string; alElegir: () => void };
}

const tonos = {
  acento: "bg-sistema-azul",
  verde: "bg-sistema-verde",
  naranja: "bg-sistema-naranja",
  rojo: "bg-sistema-rojo",
} as const;

/** Recorrido del arrastre que equivale a cerrar del todo (px), como la maqueta. */
const RECORRIDO = 70;

/**
 * Notificación tipo banner, 6B "fundido sutil": aparece difuminada en su sitio
 * (baja 26 px, crece de 0.9 a 1, se enfoca de 8 px a 0) con un resorte crítico
 * de 0.32 s, sin rebote, y se va por el mismo camino. Se cierra sola, al
 * tocarla, con Escape o deslizándola hacia arriba (con inercia).
 */
export function Notificacion({
  visible,
  alCerrar,
  titulo,
  mensaje,
  icono = "campana",
  tono = "acento",
  duracion = 4000,
  posicion = "pantalla",
  accion,
  accionIcono,
}: PropsNotificacion) {
  const [montada, setMontada] = useState(visible);
  const ref = useRef<HTMLDivElement>(null);
  const resorte = useRef<Resorte | null>(null);
  const gesto = useRef<{ y0: number; p0: number; muestras: { valor: number; t: number }[] } | null>(
    null,
  );

  if (visible && !montada) setMontada(true);

  const obtener = () => {
    if (!resorte.current)
      resorte.current = new Resorte(0, RESORTES.banner, (p, r) => {
        const el = ref.current;
        if (!el) return;
        const pc = Math.min(1, Math.max(0, p));
        el.style.visibility = p < 0.002 && r.destino === 0 ? "hidden" : "visible";
        el.style.opacity = String(pc);
        if (prefiereMenosMovimiento()) {
          el.style.transform = "translate3d(-50%, 0, 0)";
          el.style.filter = "";
          return;
        }
        el.style.transform = `translate3d(-50%, ${((1 - p) * -26).toFixed(2)}px, 0) scale(${(0.9 + 0.1 * p).toFixed(4)})`;
        el.style.filter = pc < 0.99 ? `blur(${((1 - pc) * 8).toFixed(2)}px)` : "";
      });
    return resorte.current;
  };

  useEffect(() => {
    if (!ref.current) return;
    const r = obtener();
    if (visible) {
      r.ir(1, RESORTES.banner);
      if (duracion > 0) {
        const t = window.setTimeout(alCerrar, duracion);
        return () => window.clearTimeout(t);
      }
    } else if (montada) {
      r.ir(0, {
        amortiguacion: 1,
        respuesta: RESORTES.banner.respuesta * 0.85,
        alReposo: () => setMontada(false),
      });
    }
  }, [visible, montada, duracion, alCerrar]);

  useEffect(() => () => resorte.current?.detener(), []);

  if (!montada) return null;
  return (
    <div
      ref={ref}
      role="status"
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
        let p = g.p0 + dy / RECORRIDO;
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
        const r = obtener();
        if (r.x + proyectar(vy, 0.99) / RECORRIDO < 0.6) {
          r.v = vy / RECORRIDO;
          alCerrar();
        } else r.ir(1, { ...RESORTES.banner, velocidad: vy / RECORRIDO });
      }}
      style={{ transform: "translate3d(-50%, -26px, 0)", opacity: 0, visibility: "hidden" }}
      className={clases(
        "vidrio vidrio-barra esquina-continua left-1/2 z-50 flex w-[min(24rem,calc(100%-1.5rem))] cursor-pointer touch-none items-center gap-3 rounded-[1.6rem] px-3.5 py-3 will-change-[transform,opacity,filter]",
        posicion === "pantalla"
          ? "fixed top-[max(0.5rem,env(safe-area-inset-top))]"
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
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-subencabezado font-semibold text-texto texto-sobre-vidrio">
          {titulo}
        </span>
        {mensaje ? (
          <span
            className={clases(
              "text-subencabezado text-texto-secundario",
              // Con dos botones el espacio es poco: el mensaje en una línea.
              accionIcono && accion && "truncate",
            )}
          >
            {mensaje}
          </span>
        ) : null}
      </span>
      {accionIcono ? (
        <button
          type="button"
          aria-label={accionIcono.etiqueta}
          title={accionIcono.etiqueta}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            accionIcono.alElegir();
            alCerrar();
          }}
          className={clases(
            "boton-resorte relative -my-1 inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-acento-suave text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']",
            accionIcono.texto ? "px-3" : "w-9",
          )}
        >
          <Icono nombre={accionIcono.icono} tamano={17} grosor={2.2} />
          {accionIcono.texto ? <span aria-hidden="true">{accionIcono.texto}</span> : null}
        </button>
      ) : null}
      {accion ? (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            accion.alElegir();
            alCerrar();
          }}
          className="boton-resorte relative -my-1 inline-flex h-9 shrink-0 items-center rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
        >
          {accion.etiqueta}
        </button>
      ) : null}
    </div>
  );
}

"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { clases } from "./clases";
import { prefiereMenosMovimiento, RESORTES } from "./resorte";
import { ResorteCompositor, type ObjetivoCompositor } from "./resorte-compositor";

export interface PropsPopover {
  abierto: boolean;
  alCerrar: () => void;
  /** Elemento junto al que aparece (botón que lo abre). */
  ancla: RefObject<HTMLElement | null>;
  children: ReactNode;
  /** Ancho en px (se recorta a la ventana). */
  ancho?: number;
  /** inicio: borde izquierdo con el ancla · fin: borde derecho con el ancla. Se voltea solo si no cabe. */
  alinear?: "inicio" | "fin";
  /** abajo (o arriba si no cabe) del ancla · derecha: a su lado, a la misma altura. */
  lado?: "abajo" | "derecha";
  /**
   * Velo detrás: "menu" (10 % y desenfoque, como el menú contextual del teléfono),
   * "ninguno" (popover de escritorio estilo macOS) o "auto" (menú en pantallas
   * táctiles, ninguno con ratón).
   */
  velo?: "menu" | "ninguno" | "auto";
  /** role del panel: menu, dialog… */
  role?: string;
  "aria-label"?: string;
  id?: string;
  /** Clases extra del panel (padding, radio). */
  className?: string;
  /** Teclas dentro del panel (flechas de un menú). Escape ya cierra. */
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  /** Al terminar de abrir (p. ej. para enfocar el primer elemento). */
  alAbrir?: (panel: HTMLDivElement) => void;
}

/**
 * Popover y menú de vidrio (6B "fundido sutil"): aparece en su sitio, junto a su
 * ancla, creciendo de 0.95 a 1 y fundiéndose con un resorte crítico de 0.24 s;
 * se va con 0.28 s. Vive en la capa superior (Popover API), así que funciona
 * dentro de diálogos. Escape, tocar fuera o redimensionar lo cierran.
 */
export function Popover({
  abierto,
  alCerrar,
  ancla,
  children,
  ancho = 248,
  alinear = "inicio",
  lado = "abajo",
  velo = "auto",
  role = "dialog",
  className,
  onKeyDown,
  alAbrir,
  ...resto
}: PropsPopover) {
  const capa = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const fondo = useRef<HTMLDivElement>(null);
  const resorte = useRef<ResorteCompositor | null>(null);
  const [montado, setMontado] = useState(abierto);
  if (abierto && !montado) setMontado(true);

  // En el compositor (solo transform y opacidad).
  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.menu,
      () => {
        const lista: ObjetivoCompositor[] = [];
        const opacidad = (p: number) => Math.min(1, Math.max(0, p)).toFixed(4);
        if (panel.current)
          lista.push({
            el: panel.current,
            estilo: (p) => ({
              opacity: opacidad(p),
              transform: prefiereMenosMovimiento()
                ? "scale(1)"
                : `scale(${(0.95 + 0.05 * p).toFixed(4)})`,
            }),
          });
        if (fondo.current)
          lista.push({ el: fondo.current, estilo: (p) => ({ opacity: opacidad(p) }) });
        return lista;
      },
      (p) => {
        if (panel.current)
          panel.current.style.visibility =
            p < 0.002 && resorte.current?.destino === 0 ? "hidden" : "visible";
      },
    ));

  useLayoutEffect(() => {
    if (!montado) return;
    const c = capa.current;
    const m = panel.current;
    const a = ancla.current;
    if (!c || !m || !a) return;
    const r = obtener();
    if (abierto) {
      const conVelo =
        velo === "menu" || (velo === "auto" && window.matchMedia("(pointer: coarse)").matches);
      fondo.current?.classList.toggle("velo-menu", conVelo);
      try {
        if (!c.matches(":popover-open")) c.showPopover?.();
      } catch {
        /* sin Popover API: queda como capa fija normal */
      }
      const caja = a.getBoundingClientRect();
      const w = Math.min(ancho, window.innerWidth - 16);
      m.style.width = `${w}px`;
      const alto = m.offsetHeight;
      const margen = 8;
      let left = alinear === "fin" ? caja.right - w : caja.left;
      if (left + w > window.innerWidth - margen) left = caja.right - w;
      left = Math.max(margen, Math.min(left, window.innerWidth - margen - w));
      const abajo = caja.bottom + 6 + alto < window.innerHeight - margen;
      const top = abajo ? caja.bottom + 6 : Math.max(margen, caja.top - 6 - alto);
      m.style.left = `${left}px`;
      m.style.top = `${top}px`;
      if (lado === "derecha" && caja.right + 12 + w <= window.innerWidth - margen) {
        const y = Math.max(margen, Math.min(caja.top - 24, window.innerHeight - margen - alto));
        m.style.left = `${caja.right + 12}px`;
        m.style.top = `${y}px`;
        m.style.transformOrigin = `0 ${caja.top + caja.height / 2 - y}px`;
        r.ir(1, { ...RESORTES.menu, alReposo: () => alAbrir?.(m) });
        if (prefiereMenosMovimiento()) alAbrir?.(m);
        return;
      }
      const ox = Math.min(w, Math.max(0, caja.left + caja.width / 2 - left));
      m.style.transformOrigin = `${ox}px ${abajo ? "0" : "100%"}`;
      r.ir(1, { ...RESORTES.menu, alReposo: () => alAbrir?.(m) });
      if (prefiereMenosMovimiento()) alAbrir?.(m);
    } else {
      r.ir(0, {
        ...RESORTES.menuCierre,
        alReposo: () => {
          try {
            c.hidePopover?.();
          } catch {
            /* ya estaba oculto */
          }
          setMontado(false);
        },
      });
    }
    // alAbrir y obtener son estables a efectos de la animación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, montado, ancho, alinear, lado, velo, ancla]);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = () => alCerrar();
    // Escape con el foco FUERA del panel (sigue en el ancla: el panel aún se anima, o no tiene
    // nada enfocable, como la burbuja de un evento sin enlace). El onKeyDown de la capa solo oye
    // lo de dentro. En captura y consumida: un popover abierto es lo de más arriba, así que ni un
    // diálogo debajo ni los atajos de la página se llevan esta tecla.
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target instanceof Node && capa.current?.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      alCerrar();
      ancla.current?.focus();
    };
    window.addEventListener("resize", cerrar);
    document.addEventListener("keydown", tecla, { capture: true });
    return () => {
      window.removeEventListener("resize", cerrar);
      document.removeEventListener("keydown", tecla, { capture: true });
    };
  }, [abierto, alCerrar, ancla]);

  useEffect(() => () => resorte.current?.detener(), []);

  if (!montado) return null;
  return (
    <div
      ref={capa}
      popover="manual"
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          alCerrar();
          ancla.current?.focus();
          return;
        }
        onKeyDown?.(e);
      }}
    >
      <div
        ref={fondo}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="absolute inset-0"
        onPointerDown={(e) => {
          e.preventDefault();
          alCerrar();
        }}
      />
      <div
        ref={panel}
        role={role}
        {...resto}
        style={{ visibility: "hidden", opacity: 0 }}
        className={clases(
          "vidrio vidrio-menu esquina-continua fixed z-10 overflow-hidden will-change-[transform,opacity]",
          className ?? "rounded-[1.375rem] py-1.5",
        )}
      >
        {children}
      </div>
    </div>
  );
}

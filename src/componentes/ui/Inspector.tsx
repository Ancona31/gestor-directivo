"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";
import { prefiereMenosMovimiento, Resorte, RESORTES } from "./resorte";

export interface PropsInspector {
  /** Si hay algo que inspeccionar. Al pasar a false el panel sale por donde entró. */
  abierto: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  /** Botones en la cabecera, junto a cerrar (menú, copiar…). */
  acciones?: ReactNode;
  children: ReactNode;
  /** Ancho en px (el contenido de la pantalla reserva ese espacio). */
  ancho?: number;
  /** Distancia desde arriba en px (p. ej. bajo la barra de herramientas unificada). Por omisión 8. */
  arriba?: number;
}

/**
 * Inspector de escritorio (panel derecho), estilo macOS: vidrio de menú
 * flotante separado del borde, con cabecera fija y cuerpo con scroll. Entra
 * empujando desde la derecha con el resorte de "lista → detalle" (1 · 0.40 s)
 * y sale por el mismo camino; la tabla sigue visible a su izquierda.
 * Escape (con el foco dentro) lo cierra.
 */
export function Inspector({
  abierto,
  alCerrar,
  titulo,
  subtitulo,
  acciones,
  children,
  ancho = 380,
  arriba = 8,
}: PropsInspector) {
  const panel = useRef<HTMLElement>(null);
  const resorte = useRef<Resorte | null>(null);
  const [montado, setMontado] = useState(abierto);
  const idTitulo = useId();
  if (abierto && !montado) setMontado(true);

  useLayoutEffect(() => {
    if (!panel.current) return;
    // El resorte vive lo que vive el componente, pero el <aside> se desmonta al terminar de
    // salir y al volver a abrir es OTRO elemento: cada cuadro pinta el panel montado AHORA.
    // (Antes se guardaba el primero: desde la segunda apertura se animaba un nodo ya
    // desconectado y el nuevo se quedaba invisible, con la tabla angosta reservándole sitio.)
    resorte.current ??= new Resorte(0, RESORTES.empuje, (p, r) => {
      const el = panel.current;
      if (!el) return;
      const pc = Math.min(1, Math.max(0, p));
      el.style.visibility = p < 0.002 && r.destino === 0 ? "hidden" : "visible";
      el.style.opacity = String(Math.min(1, pc * 1.4));
      el.style.transform = prefiereMenosMovimiento()
        ? ""
        : `translate3d(${((1 - p) * ((parseFloat(el.style.width) || ancho) * 0.6)).toFixed(2)}px, 0, 0)`;
    });
    const r = resorte.current;
    if (abierto) r.ir(1, RESORTES.empuje);
    else r.ir(0, { ...RESORTES.empuje, alReposo: () => setMontado(false) });
  }, [abierto, montado, ancho]);

  useEffect(() => () => resorte.current?.detener(), []);

  if (!montado) return null;
  return (
    <aside
      ref={panel}
      aria-labelledby={idTitulo}
      data-inspector={abierto ? "abierto" : "cerrando"}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          alCerrar();
        }
      }}
      style={{ width: ancho, top: arriba, visibility: "hidden", opacity: 0 }}
      className={clases(
        "vidrio vidrio-menu esquina-continua fixed right-2 bottom-2 z-20 hidden flex-col overflow-hidden rounded-[1.375rem] lg:flex",
        "will-change-[transform,opacity]",
      )}
    >
      <header className="flex shrink-0 items-start gap-2 border-b border-separador/70 px-4 pt-3.5 pb-3">
        <div className="texto-sobre-vidrio min-w-0 flex-1">
          <h2 id={idTitulo} className="truncate text-titulo-3 text-texto select-text">
            {titulo}
          </h2>
          {subtitulo ? (
            <p className="truncate text-pie text-texto-secundario select-text">{subtitulo}</p>
          ) : null}
        </div>
        {acciones}
        <button
          type="button"
          onClick={alCerrar}
          aria-label="Cerrar el inspector"
          title="Cerrar (Esc)"
          className="boton-resorte relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-relleno text-texto-secundario after:absolute after:-inset-1.5 after:content-[''] hover:text-texto"
        >
          <Icono nombre="cruz" tamano={15} grosor={2.4} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">{children}</div>
    </aside>
  );
}

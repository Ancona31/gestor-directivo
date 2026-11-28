"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";

export interface PropsModal {
  abierto: boolean;
  /** Se llama al pulsar Escape, tocar el velo o el botón de cerrar. */
  alCerrar: () => void;
  titulo: ReactNode;
  descripcion?: ReactNode;
  children?: ReactNode;
  /** Botones al pie. En móvil quedan apilados a todo lo ancho. */
  acciones?: ReactNode;
  /** Ancho máximo en escritorio. */
  tamano?: "chico" | "mediano" | "grande";
  /** Si es false, tocar el velo no cierra (para formularios largos). */
  cerrarConVelo?: boolean;
}

const anchos = { chico: "sm:max-w-sm", mediano: "sm:max-w-lg", grande: "sm:max-w-2xl" } as const;

const enfocables =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function prefiereMenosMovimiento() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Diálogo modal sobre <dialog> nativo: el resto de la página queda inerte,
 * el foco se queda dentro (Tab y Mayús+Tab dan la vuelta), Escape cierra y
 * el foco regresa a quien lo abrió. En móvil es una hoja que sube desde abajo;
 * desde 640 px es una ventana centrada.
 */
export function Modal({
  abierto,
  alCerrar,
  titulo,
  descripcion,
  children,
  acciones,
  tamano = "mediano",
  cerrarConVelo = true,
}: PropsModal) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idDescripcion = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierto && !dialogo.open) {
      dialogo.removeAttribute("data-cerrando");
      dialogo.showModal();
      return;
    }
    if (!abierto && dialogo.open) {
      if (prefiereMenosMovimiento()) {
        dialogo.close();
        return;
      }
      // Sale por el mismo camino por el que entró, y luego se cierra.
      dialogo.setAttribute("data-cerrando", "");
      const terminar = () => {
        dialogo.removeAttribute("data-cerrando");
        if (dialogo.open) dialogo.close();
      };
      const respaldo = window.setTimeout(terminar, 400);
      dialogo.addEventListener("animationend", terminar, { once: true });
      return () => {
        window.clearTimeout(respaldo);
        dialogo.removeEventListener("animationend", terminar);
      };
    }
  }, [abierto]);

  function alTeclear(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key !== "Tab" || !ref.current) return;
    const elementos = Array.from(ref.current.querySelectorAll<HTMLElement>(enfocables)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (elementos.length === 0) return;
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      aria-describedby={descripcion ? idDescripcion : undefined}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      onClick={(e) => {
        if (cerrarConVelo && e.target === e.currentTarget) alCerrar();
      }}
      onKeyDown={alTeclear}
      className={clases(
        "group/modal m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden p-0 text-texto",
        "rounded-t-xl bg-superficie-elevada shadow-modal",
        "backdrop:bg-velo",
        // Móvil: hoja inferior
        "[&[open]:not([data-cerrando])]:animate-hoja-subir [&[data-cerrando]]:animate-hoja-bajar",
        "open:backdrop:animate-aparecer",
        // Escritorio: ventana centrada
        "sm:m-auto sm:w-[calc(100%-2rem)] sm:rounded-xl",
        "sm:[&[open]:not([data-cerrando])]:animate-modal-aparecer sm:[&[data-cerrando]]:animate-modal-desaparecer",
        anchos[tamano],
      )}
    >
      <div className="flex max-h-[92dvh] flex-col">
          <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-borde-control/60 sm:hidden" />
          <header className="flex items-start gap-3 px-5 pt-3 pb-2 sm:pt-5">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 id={idTitulo} className="text-titulo text-texto">
                {titulo}
              </h2>
              {descripcion ? (
                <p id={idDescripcion} className="text-nota text-texto-secundario">
                  {descripcion}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={alCerrar}
              aria-label="Cerrar"
              className="-mt-1 -mr-2 inline-flex size-toque shrink-0 items-center justify-center rounded-full text-texto-secundario hover:bg-superficie-presionada"
            >
              <Icono nombre="cruz" tamano={22} />
            </button>
          </header>
          {children ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2">{children}</div> : null}
          {acciones ? (
            <footer className="flex flex-col-reverse gap-2 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
              {acciones}
            </footer>
          ) : (
            <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
          )}
      </div>
    </dialog>
  );
}

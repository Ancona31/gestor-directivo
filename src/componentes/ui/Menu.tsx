"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { Popover } from "./Popover";

export interface OpcionMenu {
  etiqueta: string;
  icono?: NombreIcono;
  destructiva?: boolean;
  /** Palomita a la izquierda (opción vigente de un menú de elección). */
  marcada?: boolean;
  deshabilitada?: boolean;
  alElegir: () => void;
}

export type ElementoMenu = OpcionMenu | "separador";

export interface PropsMenu {
  /** Nombre accesible del botón que abre el menú. */
  etiqueta: string;
  opciones: ElementoMenu[];
  /** Contenido del botón. Por omisión, "···" en un círculo de vidrio. */
  disparador?: ReactNode;
  claseDisparador?: string;
  /** Título pequeño arriba del menú. */
  titulo?: string;
  /** Filas de 30 px y texto de 13 px (menús de escritorio, estilo macOS). */
  compacto?: boolean;
  /** Atajo visible a la derecha de cada opción, por etiqueta (p. ej. {"Imprimir censo": "⌘P"}). */
  atajos?: Record<string, string>;
}

/**
 * Menú contextual de vidrio (6B "fundido sutil"): aparece junto a su botón
 * creciendo de 0.95 a 1 y fundiéndose (resorte 1 · 0.24 s); en pantallas
 * táctiles detrás hay un velo muy leve que desenfoca. Vive en la capa superior
 * (Popover API), así que funciona también dentro de una tarjeta modal.
 * Teclado: flechas, Inicio/Fin, Escape y Tab, como un menú.
 */
export function Menu({
  etiqueta,
  opciones,
  disparador,
  claseDisparador,
  titulo,
  compacto = false,
  atajos,
}: PropsMenu) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();

  function cerrar(devolverFoco = true, accion?: () => void) {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
    accion?.();
  }

  function teclear(e: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      ),
    );
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      e.preventDefault();
      cerrar();
    }
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => (abierto ? cerrar() : setAbierto(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !abierto) {
            e.preventDefault();
            setAbierto(true);
          }
        }}
        className={
          claseDisparador ??
          "vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 shrink-0 items-center justify-center rounded-full text-acento after:absolute after:-inset-0.5 after:content-['']"
        }
      >
        {disparador ?? <Icono nombre="mas-opciones" tamano={20} />}
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => cerrar(false)}
        ancla={boton}
        ancho={compacto ? 224 : 248}
        alinear="fin"
        velo="auto"
        role="menu"
        id={id}
        aria-label={titulo ?? etiqueta}
        className={compacto ? "rounded-[0.75rem] p-1" : "rounded-[1.375rem] py-1.5"}
        onKeyDown={teclear}
        alAbrir={(m) => {
          m.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus({
            preventScroll: true,
          });
        }}
      >
        {titulo ? (
          <p
            className={clases(
              "text-texto-secundario",
              compacto
                ? "px-2.5 pt-1 pb-0.5 text-leyenda font-semibold"
                : "px-[1.125rem] pt-1.5 pb-1 text-pie",
            )}
          >
            {titulo}
          </p>
        ) : null}
        {opciones.map((o, i) =>
          o === "separador" ? (
            <div
              key={`sep-${i}`}
              role="separator"
              className={compacto ? "mx-2.5 my-1 h-px bg-separador" : "my-1 h-1.5 bg-relleno"}
            />
          ) : (
            <button
              key={o.etiqueta}
              type="button"
              role="menuitem"
              aria-disabled={o.deshabilitada || undefined}
              onClick={() => {
                if (o.deshabilitada) return;
                cerrar(true, o.alElegir);
              }}
              className={clases(
                "flex w-full items-center text-left outline-none",
                compacto
                  ? "min-h-[1.875rem] gap-2 rounded-[0.4375rem] px-2.5 text-pie focus-visible:bg-acento-solido focus-visible:text-sobre-acento [@media(hover:hover)]:hover:bg-acento-solido [@media(hover:hover)]:hover:text-sobre-acento"
                  : "min-h-toque gap-3 px-[1.125rem] text-cuerpo focus-visible:bg-relleno-fuerte active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno",
                o.destructiva ? "text-rojo-texto" : "text-texto",
                o.deshabilitada && "opacity-40",
              )}
            >
              <span className={compacto ? "w-3.5 shrink-0" : "w-4 shrink-0"}>
                {o.marcada ? (
                  <Icono nombre="cheque" tamano={compacto ? 13 : 16} grosor={2.6} />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">{o.etiqueta}</span>
              {atajos?.[o.etiqueta] ? (
                <kbd className="font-sans text-leyenda tracking-wide opacity-60">
                  {atajos[o.etiqueta]}
                </kbd>
              ) : null}
              {o.icono ? <Icono nombre={o.icono} tamano={compacto ? 15 : 18} /> : null}
            </button>
          ),
        )}
      </Popover>
    </>
  );
}

"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { clases, Icono, Popover, useNavegar, type NombreIcono } from "@/componentes/ui";
import {
  BLOQUES,
  RUTA_CONFIGURACION,
  RUTA_INICIO_JEFE,
  iconoVista,
  nombreVista,
  vistaDeRuta,
} from "@/lib/navegacion/bloques";

interface Opcion {
  clave: string;
  etiqueta: string;
  icono: NombreIcono;
  href: string;
  actual: boolean;
}

/**
 * Teléfono del jefe (como .blk-pill y .menu de navegacion-bloques.html): píldora de vidrio con el
 * bloque actual; al tocarla, un menú con Inicio, los bloques que existen y Configuración. Las
 * pestañas de abajo cambian según el bloque. Teclado: flechas, Inicio/Fin y Escape.
 */
export function PildoraBloque({ activo }: { activo: string }) {
  const vista = vistaDeRuta(activo);
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const navegar = useNavegar();

  const opciones: (Opcion | "separador")[] = [
    {
      clave: "inicio",
      etiqueta: "Inicio",
      icono: "casa",
      href: RUTA_INICIO_JEFE,
      actual: vista.tipo === "inicio",
    },
    "separador",
    ...BLOQUES.map((b) => ({
      clave: b.clave,
      etiqueta: b.etiqueta,
      icono: b.icono,
      href: b.destinos[0].href,
      actual: vista.tipo === "bloque" && vista.bloque.clave === b.clave,
    })),
    "separador",
    {
      clave: "configuracion",
      etiqueta: "Configuración",
      icono: "engrane",
      href: RUTA_CONFIGURACION,
      actual: vista.tipo === "configuracion",
    },
  ];

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  }

  function teclear(e: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    const ir = (j: number) => {
      e.preventDefault();
      items[(j + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") ir(i + 1);
    else if (e.key === "ArrowUp") ir(i - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(items.length - 1);
    else if (e.key === "Tab") {
      e.preventDefault();
      cerrar();
    }
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        data-pildora-bloque
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        aria-label={`Bloque: ${nombreVista(vista)}. Cambiar de bloque`}
        onClick={() => (abierto ? cerrar() : setAbierto(true))}
        className="vidrio vidrio-pestanas boton-resorte texto-sobre-vidrio relative inline-flex h-[34px] max-w-full items-center gap-1.5 rounded-full pr-2.5 pl-3 text-[0.875rem] font-semibold text-texto after:absolute after:-inset-1 after:content-['']"
      >
        <Icono nombre={iconoVista(vista)} tamano={16} className="text-sistema-azul" />
        <span className="truncate">{nombreVista(vista)}</span>
        <Icono nombre="chevron-abajo" tamano={14} className="text-texto-secundario" />
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => cerrar(false)}
        ancla={boton}
        ancho={236}
        alinear="inicio"
        velo="auto"
        role="menu"
        id={id}
        aria-label="Cambiar de bloque"
        className="rounded-[1.25rem] p-1.5"
        onKeyDown={teclear}
        alAbrir={(m) =>
          (
            m.querySelector<HTMLElement>('[role="menuitem"][aria-current="true"]') ??
            m.querySelector<HTMLElement>('[role="menuitem"]')
          )?.focus({ preventScroll: true })
        }
      >
        {opciones.map((o, i) =>
          o === "separador" ? (
            <div key={`sep-${i}`} role="separator" className="mx-2 my-1 h-px bg-separador" />
          ) : (
            <button
              key={o.clave}
              type="button"
              role="menuitem"
              aria-current={o.actual ? "true" : undefined}
              onClick={() => {
                cerrar(false);
                if (!o.actual) navegar(o.href, "pestana");
              }}
              className={clases(
                "flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[0.9375rem] text-texto outline-none focus-visible:bg-relleno-fuerte active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno-suave",
                o.actual && "font-semibold",
              )}
            >
              <Icono nombre={o.icono} tamano={20} />
              <span className="min-w-0 flex-1">{o.etiqueta}</span>
              {o.actual ? (
                <Icono nombre="cheque" tamano={18} grosor={2.4} className="text-sistema-azul" />
              ) : null}
            </button>
          ),
        )}
      </Popover>
    </>
  );
}

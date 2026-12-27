"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  clases,
  Icono,
  Popover,
  useMarcoCubierto,
  useNavegar,
  type NombreIcono,
} from "@/componentes/ui";
import {
  BLOQUES,
  BLOQUES_PRONTO,
  RUTA_CONFIGURACION,
  RUTA_INICIO_JEFE,
  iconoVista,
  nombreVista,
  seccionesDelPersonal,
  vistaDeRuta,
} from "@/lib/navegacion/bloques";
import type { PersonaMarco } from "./persona";

interface Opcion {
  clave: string;
  etiqueta: string;
  icono: NombreIcono;
  /** null: bloque que aún no existe («pronto»): atenuado y sin navegar. */
  href: string | null;
  actual: boolean;
}

/**
 * Teléfono: la píldora de módulos, con el ícono de dónde estás. Al tocarla, un menú con Inicio, los
 * bloques que existen, los que aún no (atenuados, «pronto», sin navegar; decisión 29 del 2 dic) y
 * Configuración. Teclado: flechas, Inicio/Fin y Escape.
 *
 * Hay una sola, en el layout del personal: fija contra la ventana, del mismo tamaño y en el mismo
 * lugar en todas las pantallas (centrada a 30 px de la franja del sistema, como «‹ volver»), y fuera
 * de lo que se anima al navegar. Solo ícono: así cabe igual junto a Día · Semana · Mes en 320 px; el
 * nombre de la pantalla ya lo dice su título. Las pantallas le dejan `HuecoDePildora`.
 */
export function PildoraBloque({
  activo,
  personal = null,
}: {
  activo: string;
  /** Sin jefatura: quién es, y solo ve los módulos con algo autorizado para su rol. */
  personal?: Pick<PersonaMarco, "tipo"> | null;
}) {
  const vista = vistaDeRuta(activo);
  const cubierta = useMarcoCubierto();
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const navegar = useNavegar();

  const todas: (Opcion | "separador")[] = [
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
    ...BLOQUES_PRONTO.map((b) => ({
      clave: b.clave,
      etiqueta: b.etiqueta,
      icono: b.icono,
      href: null,
      actual: false,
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
  const suyos = personal ? seccionesDelPersonal(personal.tipo) : [];
  const opciones = personal
    ? todas.filter((o) => o !== "separador" && suyos.some((s) => s.bloque.clave === o.clave))
    : todas;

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
        inert={cubierta}
        style={{ viewTransitionName: "barra-modulos" }}
        className="vidrio vidrio-pestanas boton-resorte texto-sobre-vidrio fixed top-[calc(var(--zona-superior)+0.75rem)] left-[max(1rem,env(safe-area-inset-left))] z-20 inline-flex h-9 w-[3.125rem] items-center justify-center gap-0.5 rounded-full text-texto after:absolute after:-inset-1 after:content-[''] md:hidden"
      >
        <Icono nombre={iconoVista(vista)} tamano={18} className="text-sistema-azul" />
        <Icono nombre="chevron-abajo" tamano={12} grosor={2.4} className="text-texto-secundario" />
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
              aria-disabled={o.href === null ? "true" : undefined}
              data-bloque-pronto={o.href === null ? o.clave : undefined}
              onClick={() => {
                if (o.href === null) return;
                cerrar(false);
                if (!o.actual) navegar(o.href, "pestana");
              }}
              className={clases(
                "flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[0.9375rem] outline-none focus-visible:bg-relleno-fuerte",
                o.href === null
                  ? "cursor-default text-texto-terciario"
                  : "text-texto active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno-suave",
                o.actual && "font-semibold",
              )}
            >
              <Icono nombre={o.icono} tamano={20} />
              <span className="min-w-0 flex-1">{o.etiqueta}</span>
              {o.href === null ? (
                <small className="text-[0.75rem] font-semibold">pronto</small>
              ) : o.actual ? (
                <Icono nombre="cheque" tamano={18} grosor={2.4} className="text-sistema-azul" />
              ) : null}
            </button>
          ),
        )}
      </Popover>
    </>
  );
}

"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { prefiereMenosMovimiento } from "./resorte";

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
}

type Fase = "cerrado" | "abriendo" | "abierto" | "cerrando";

function curvaResorte() {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--ease-resorte").trim();
  return v || "cubic-bezier(0.2, 0.9, 0.25, 1)";
}

/**
 * Menú contextual de iOS 26: el botón de vidrio se transforma en el menú (el
 * menú crece desde el rectángulo del botón con un resorte y vuelve a él al
 * cerrar), detrás se atenúa y desenfoca la pantalla. Vive en la capa superior
 * (Popover API), así que funciona también dentro de una Hoja.
 * Teclado: flechas, Inicio/Fin, Escape y Tab, como un menú.
 */
export function Menu({ etiqueta, opciones, disparador, claseDisparador, titulo }: PropsMenu) {
  const [fase, setFase] = useState<Fase>("cerrado");
  const boton = useRef<HTMLButtonElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  const id = useId();
  const montado = fase !== "cerrado";

  // Coloca el menú junto al botón y lo hace crecer desde él.
  useLayoutEffect(() => {
    if (fase !== "abriendo" || !boton.current || !menu.current || !capa.current) return;
    const c = capa.current;
    try {
      c.showPopover?.();
    } catch {
      /* sin Popover API: queda como capa fija normal */
    }
    document.documentElement.setAttribute("data-menu-abierto", "");
    const r = boton.current.getBoundingClientRect();
    const m = menu.current;
    const ancho = m.offsetWidth;
    const alto = m.offsetHeight;
    const margen = 8;
    const alinearDerecha = r.left + ancho > window.innerWidth - margen;
    const left = Math.max(margen, alinearDerecha ? r.right - ancho : r.left);
    const abajo = r.bottom + 8 + alto < window.innerHeight - margen;
    const top = abajo ? r.bottom + 8 : Math.max(margen, r.top - 8 - alto);
    m.style.left = `${left}px`;
    m.style.top = `${top}px`;
    m.style.visibility = "visible";
    if (!prefiereMenosMovimiento()) {
      const curva = curvaResorte();
      m.animate(
        [
          {
            transform: `translate(${r.left - left}px, ${r.top - top}px) scale(${r.width / ancho}, ${r.height / alto})`,
            borderRadius: `${Math.max(r.height, 18)}px`,
            opacity: 0.85,
          },
          { transform: "none", borderRadius: "1.25rem", opacity: 1 },
        ],
        { duration: 460, easing: curva, fill: "both" },
      );
      m.querySelector<HTMLElement>("[data-contenido]")?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 220,
        delay: 90,
        easing: "ease-out",
        fill: "both",
      });
      velo.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 260,
        easing: "ease-out",
        fill: "both",
      });
    }
    m.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    setFase("abierto");
  }, [fase]);

  function cerrar(devolverFoco = true, despues?: () => void) {
    if (fase === "cerrado" || fase === "cerrando") return;
    setFase("cerrando");
    const terminar = () => {
      try {
        capa.current?.hidePopover?.();
      } catch {
        /* ya estaba oculto */
      }
      document.documentElement.removeAttribute("data-menu-abierto");
      setFase("cerrado");
      if (devolverFoco) boton.current?.focus();
      despues?.();
    };
    const m = menu.current;
    const r = boton.current?.getBoundingClientRect();
    if (!m || !r || prefiereMenosMovimiento()) {
      terminar();
      return;
    }
    const caja = m.getBoundingClientRect();
    m.querySelector<HTMLElement>("[data-contenido]")?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 120,
      fill: "both",
    });
    velo.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 220,
      easing: "ease-in",
      fill: "both",
    });
    const anim = m.animate(
      [
        { transform: "none", opacity: 1 },
        {
          transform: `translate(${r.left - caja.left}px, ${r.top - caja.top}px) scale(${r.width / caja.width}, ${r.height / caja.height})`,
          opacity: 0,
        },
      ],
      { duration: 260, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "both" },
    );
    anim.onfinish = terminar;
  }

  useEffect(() => {
    if (fase !== "abierto") return;
    const reajustar = () => cerrar(false);
    window.addEventListener("resize", reajustar);
    return () => window.removeEventListener("resize", reajustar);
  });

  useEffect(() => () => document.documentElement.removeAttribute("data-menu-abierto"), []);

  function teclear(e: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      ) ?? [],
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
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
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
        aria-expanded={fase === "abierto" || fase === "abriendo"}
        aria-controls={montado ? id : undefined}
        onClick={() => (montado ? cerrar() : setFase("abriendo"))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !montado) {
            e.preventDefault();
            setFase("abriendo");
          }
        }}
        className={clases(
          claseDisparador ??
            "vidrio relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-acento transition-transform duration-(--duracion-instante) active:scale-95 after:absolute after:-inset-1 after:content-['']",
          // El botón "se convierte" en el menú: se oculta mientras está abierto.
          montado && "opacity-0",
        )}
      >
        {disparador ?? <Icono nombre="mas-opciones" tamano={20} />}
      </button>
      {montado ? (
        <div
          ref={capa}
          popover="manual"
          className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0"
          onKeyDown={teclear}
        >
          <div
            ref={velo}
            aria-hidden="true"
            className="velo-desenfocado absolute inset-0 opacity-60"
            onPointerDown={() => cerrar(false)}
          />
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={titulo ?? etiqueta}
            style={{ visibility: "hidden", transformOrigin: "0 0" }}
            className="vidrio esquina-continua fixed z-10 w-[min(15.5rem,calc(100vw-1rem))] overflow-hidden rounded-[1.25rem] py-1.5 will-change-transform"
          >
            <div data-contenido>
              {titulo ? (
                <p className="px-4 pt-1.5 pb-1 text-pie text-texto-secundario">{titulo}</p>
              ) : null}
              {opciones.map((o, i) =>
                o === "separador" ? (
                  <div
                    key={`sep-${i}`}
                    role="separator"
                    className="mx-4 my-1.5 h-px bg-separador"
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
                      "flex min-h-toque w-full items-center gap-3 px-4 text-left text-cuerpo outline-none",
                      "focus-visible:bg-relleno-fuerte active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno",
                      o.destructiva ? "text-rojo-texto" : "text-texto",
                      o.deshabilitada && "opacity-40",
                    )}
                  >
                    <span className="w-4 shrink-0">
                      {o.marcada ? <Icono nombre="cheque" tamano={16} grosor={2.6} /> : null}
                    </span>
                    <span className="min-w-0 flex-1">{o.etiqueta}</span>
                    {o.icono ? <Icono nombre={o.icono} tamano={19} /> : null}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

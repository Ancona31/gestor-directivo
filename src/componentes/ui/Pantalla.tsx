"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { HuecoDePildora, useMarco } from "./contexto-marco";
import { Icono } from "./Icono";
import { EnlaceTransicion } from "./navegacion-transicion";

export interface PropsPantalla {
  /** Título grande; al desplazar se colapsa en la barra de navegación. */
  titulo: string;
  /** Línea secundaria bajo el título grande. */
  subtitulo?: ReactNode;
  /**
   * Botón de volver (chevron + nombre de la pantalla anterior). `soloTelefono`: en escritorio no
   * se muestra (la barra superior del jefe ya lleva a ese destino, p. ej. "Inicio"). Sin él, la
   * Pantalla usa el padre lógico de su ruta que da el marco de navegación (padreDeRuta).
   */
  volver?: {
    href: string;
    etiqueta: string;
    soloTelefono?: boolean;
    /** Al tocarlo, antes de navegar: con `preventDefault` se queda (volver un paso del formulario). */
    alTocar?: (e: MouseEvent<HTMLAnchorElement>) => void;
  };
  /** Contenido a la izquierda de la barra en lugar de "volver" (p. ej. "Cancelar"). */
  izquierda?: ReactNode;
  /** Botones a la derecha de la barra (círculos de vidrio, Menu…). */
  acciones?: ReactNode;
  /** Va debajo del título grande y se queda con él (p. ej. BarraBusqueda). */
  encabezado?: ReactNode;
  /** lectura: columna de ~720 px · amplio: hasta ~1200 px (tablas). */
  ancho?: "lectura" | "amplio";
  /**
   * Encabezado compacto en escritorio (≥ 1024 px): título, subtítulo y `aLaDerecha` en una sola
   * línea, con las acciones al final de esa misma línea y sin la barra de arriba. En el teléfono
   * no cambia nada (título grande y barra con sus acciones). Por omisión, apagado.
   */
  compactoEscritorio?: boolean;
  /**
   * Con `compactoEscritorio`: lo que va a la derecha del título en escritorio (p. ej. un
   * buscador). En el teléfono va debajo del subtítulo, como `encabezado`.
   */
  aLaDerecha?: ReactNode;
  children: ReactNode;
}

const CONSULTA_ESCRITORIO = "(min-width: 1024px)";

/** ¿Pantalla de escritorio? null en el servidor y al hidratar (no se adivina). */
function useEscritorio(activo: boolean): boolean | null {
  return useSyncExternalStore(
    (avisar) => {
      if (!activo) return () => {};
      const mq = window.matchMedia(CONSULTA_ESCRITORIO);
      mq.addEventListener("change", avisar);
      return () => mq.removeEventListener("change", avisar);
    },
    () => (activo ? window.matchMedia(CONSULTA_ESCRITORIO).matches : false),
    () => null,
  );
}

const anchos = { lectura: "max-w-3xl", amplio: "max-w-6xl" } as const;

/**
 * Pantalla de iOS con título grande que se colapsa al desplazar dentro de la
 * barra de navegación. La barra es transparente arriba y, al pasar contenido
 * por debajo, aparece el borde de desplazamiento (desenfoque que se desvanece).
 */
export function Pantalla({
  titulo,
  subtitulo,
  volver: volverPropio,
  izquierda,
  acciones,
  encabezado,
  ancho = "lectura",
  compactoEscritorio = false,
  aLaDerecha,
  children,
}: PropsPantalla) {
  // Las acciones se pintan una sola vez: en la barra (teléfono, o sin modo compacto) o al final
  // de la línea del título (escritorio compacto).
  const escritorio = useEscritorio(compactoEscritorio);
  const accionesEnLinea = compactoEscritorio && escritorio === true;
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const [colapsado, setColapsado] = useState(false);
  // Algo pasa por debajo de la barra (cualquier desplazamiento): la barra toma su material para
  // que lo de atrás (el título grande) no se lea encimado con sus botones (f1-cierre-piso).
  const [cubierto, setCubierto] = useState(false);
  // Marco por bloques: en escritorio la barra superior del jefe ya es la barra fija (una sola
  // capa de vidrio); en el teléfono la píldora de módulos (del layout) va a la izquierda: aquí solo
  // se le deja su lugar.
  const { conBarraSuperior, pildoraTelefono, volver: volverDelMarco } = useMarco();
  // Sin «volver» propio (ni «izquierda»), el padre lógico de la ruta que da el marco.
  const volver =
    volverPropio ?? (izquierda || pildoraTelefono ? undefined : (volverDelMarco ?? undefined));

  useEffect(() => {
    const h1 = tituloRef.current;
    if (!h1 || typeof IntersectionObserver === "undefined") return;
    const observador = new IntersectionObserver(
      ([e]) => setColapsado(!e.isIntersecting && e.boundingClientRect.top < 80),
      { rootMargin: "-60px 0px 0px 0px", threshold: 0 },
    );
    observador.observe(h1);
    const alDesplazar = () => setCubierto(window.scrollY > 1);
    alDesplazar();
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => {
      observador.disconnect();
      window.removeEventListener("scroll", alDesplazar);
    };
  }, []);

  return (
    <div
      className={clases(
        "flex flex-1 flex-col",
        // Hasta dónde llega lo fijo de arriba (la franja del sistema y esta barra; en escritorio del
        // jefe, su barra superior): lo pegajoso del contenido se pega justo debajo, no detrás.
        "[--alto-barra-pantalla:calc(var(--zona-superior)+3.5rem)]",
        conBarraSuperior
          ? "md:[--alto-barra-pantalla:var(--alto-barra-superior)]"
          : compactoEscritorio
            ? "md:[--alto-barra-pantalla:calc(var(--zona-superior)+3.25rem)] lg:[--alto-barra-pantalla:var(--alto-barra-superior)]"
            : "md:[--alto-barra-pantalla:calc(var(--zona-superior)+3.25rem)]",
      )}
    >
      <header
        className={clases(
          "sticky top-0 z-20 pt-[var(--zona-superior)]",
          // Teléfono: 12 px de aire entre la franja del sistema y la píldora o «volver» (h-9 en una
          // fila de 3.25rem ya deja 8 px; esto suma 4).
          "max-md:pt-[calc(var(--zona-superior)+0.25rem)]",
          // Con la barra superior del jefe, esa barra ya libra la franja del sistema.
          conBarraSuperior && "md:static md:pt-0",
          // Sin nada que mostrar en escritorio (ni volver ni acciones), la barra no ocupa lugar.
          conBarraSuperior &&
            (!volver || volver.soloTelefono) &&
            !izquierda &&
            !acciones &&
            "md:hidden",
          compactoEscritorio && "lg:hidden",
        )}
      >
        <div
          aria-hidden="true"
          className={clases(
            "borde-desplazamiento borde-barra pointer-events-none absolute inset-x-0 top-0 -bottom-5 transition-opacity duration-(--duracion-media)",
            cubierto ? "opacity-100" : "opacity-0",
            conBarraSuperior && "md:hidden",
          )}
        />
        <div
          className={clases(
            // Los lados se reparten por igual (título centrado) pero nunca bajan de lo que
            // ocupan: si no cabe todo, el título se recorta en vez de encimarse con ellos.
            "relative mx-auto flex h-[3.25rem] items-center gap-2 px-4 sm:px-6",
            anchos[ancho],
          )}
        >
          <div className="flex flex-1 basis-0 justify-start">
            {volver ? (
              <EnlaceTransicion
                href={volver.href}
                transicion="volver"
                onClick={volverPropio?.alTocar}
                className={clases(
                  "vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 max-w-full items-center gap-0.5 rounded-full pr-3.5 pl-2 text-cuerpo text-acento after:absolute after:-inset-1 after:content-['']",
                  volver.soloTelefono && "md:hidden",
                )}
              >
                <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
                <span className="truncate">{volver.etiqueta}</span>
              </EnlaceTransicion>
            ) : pildoraTelefono ? (
              <>
                <HuecoDePildora />
                {izquierda ? <span className="contents max-md:hidden">{izquierda}</span> : null}
              </>
            ) : (
              izquierda
            )}
          </div>
          <p
            aria-hidden="true"
            className={clases(
              "titulo-barra min-w-0 truncate text-center text-encabezado text-texto transition-[opacity,transform] duration-(--duracion-media) ease-resorte",
              colapsado ? "opacity-100" : "translate-y-1 opacity-0",
              conBarraSuperior && "md:invisible",
            )}
          >
            {titulo}
          </p>
          <div className="flex flex-1 basis-0 items-center justify-end gap-2">
            {accionesEnLinea ? null : acciones}
          </div>
        </div>
      </header>
      <div className={clases("mx-auto flex w-full flex-1 flex-col px-4 sm:px-6", anchos[ancho])}>
        {compactoEscritorio ? (
          <div data-encabezado-pantalla="" className="pb-4 lg:pt-5 lg:pb-3">
            {/* El título (y su subtítulo) va en su propio renglón; el buscador y las acciones, en el
                de abajo. Nada comparte renglón con el título: a ningún ancho, con la barra lateral
                abierta o plegada, se le enciman (regla del jefe, 16 dic). */}
            <div className="min-w-0 lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-3">
              <h1
                ref={tituloRef}
                className="titulo-grande-colapsable text-titulo-grande text-texto lg:text-titulo-1"
              >
                {titulo}
              </h1>
              {subtitulo ? (
                <p className="mt-0.5 text-subencabezado text-texto-secundario lg:mt-0 lg:min-w-0">
                  {subtitulo}
                </p>
              ) : null}
            </div>
            {aLaDerecha || (accionesEnLinea && acciones) ? (
              // El buscador se angosta hasta su mínimo y, si aun así no cabe, las acciones bajan a
              // otro renglón (envuelven): nunca se enciman entre sí.
              <div className="max-lg:mt-4 lg:mt-3 lg:flex lg:flex-wrap lg:items-center lg:gap-2">
                {aLaDerecha ? (
                  <div className="lg:max-w-[23rem] lg:min-w-48 lg:flex-1 lg:basis-[23rem]">
                    {aLaDerecha}
                  </div>
                ) : null}
                {accionesEnLinea && acciones ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 max-lg:hidden lg:ml-auto">
                    {acciones}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div data-encabezado-pantalla="" className="pb-4">
            <h1 ref={tituloRef} className="titulo-grande-colapsable text-titulo-grande text-texto">
              {titulo}
            </h1>
            {subtitulo ? (
              <p className="mt-0.5 text-subencabezado text-texto-secundario">{subtitulo}</p>
            ) : null}
          </div>
        )}
        {encabezado ? <div className="pb-4">{encabezado}</div> : null}
        {children}
      </div>
    </div>
  );
}

/** Botón redondo de vidrio para la barra de navegación (ícono + etiqueta accesible). */
export function BotonBarra({
  icono,
  etiqueta,
  onClick,
}: {
  icono: Parameters<typeof Icono>[0]["nombre"];
  etiqueta: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      onClick={onClick}
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-9 items-center justify-center rounded-full text-acento after:absolute after:-inset-1 after:content-['']"
    >
      <Icono nombre={icono} tamano={19} grosor={2.2} />
    </button>
  );
}

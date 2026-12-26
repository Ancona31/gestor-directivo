"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clases, Icono } from "@/componentes/ui";
import { lugarDelPaciente } from "@/lib/dominio/pendientes-de-hoy";
import type { GrupoDeVista } from "@/lib/dominio/pendientes-vista";
import { CabeceraGrupo, CuerpoGrupo, EnlaceFicha } from "./GrupoPendientes";

/** Lo que se deja abajo de la tarjeta: el indicador, los puntos y la barra de pestañas. */
const RESERVA_ABAJO = 176;
const ALTO_MINIMO = 360;
const ESPACIO = 10;
/** Respaldo de `scrollend`: sin un solo movimiento en este tiempo, el carril ya se detuvo. */
const SIN_MOVERSE = 160;
const SIN_ARRANCAR = 500;

const quieto = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Celular, por cama: una tarjeta por cama que se desliza de izquierda a derecha (scroll-snap, la
 * siguiente asoma por la orilla) y se desplaza por dentro si tiene muchos pendientes. Abajo,
 * «Cama 302 · 2 de 7» con flechas y los puntos (verde: cama completa).
 */
export function Carrusel({ grupos }: { grupos: GrupoDeVista[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  const [alto, setAlto] = useState<number | null>(null);
  const i = Math.max(0, Math.min(indice, grupos.length - 1));

  useLayoutEffect(() => {
    const medir = () => {
      const c = ref.current;
      if (!c) return;
      const arriba = c.getBoundingClientRect().top + window.scrollY;
      setAlto(Math.max(ALTO_MINIMO, Math.round(window.innerHeight - arriba - RESERVA_ABAJO)));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);

  const paso = useCallback(() => {
    const t = ref.current?.querySelector<HTMLElement>("[data-tarjeta-cama]");
    return t ? t.getBoundingClientRect().width + ESPACIO : 1;
  }, []);

  /**
   * A dónde va el carril por un toque en la flecha o en un punto. Mientras va de camino no se mide:
   * a la mitad marcaría la cama que va pasando y el siguiente toque saldría de ahí.
   */
  const destino = useRef<number | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Se suelta el destino y manda otra vez lo que está a la vista. */
  const soltar = useCallback(() => {
    clearTimeout(espera.current);
    destino.current = null;
    const c = ref.current;
    if (c) setIndice(Math.round(c.scrollLeft / paso()));
  }, [paso]);

  const soltarEn = useCallback(
    (ms: number) => {
      clearTimeout(espera.current);
      espera.current = setTimeout(soltar, ms);
    },
    [soltar],
  );

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const alDeslizar = () => {
      if (destino.current === null) soltar();
      else soltarEn(SIN_MOVERSE);
    };
    // El final de un viaje que otro toque interrumpió también avisa: ese no suelta el destino nuevo.
    const alDetenerse = () => {
      const n = destino.current;
      const tope = c.scrollWidth - c.clientWidth;
      if (n !== null && Math.abs(c.scrollLeft - Math.min(n * paso(), tope)) > 2) {
        soltarEn(SIN_MOVERSE);
      } else soltar();
    };
    const pasivo = { passive: true } as const;
    c.addEventListener("scroll", alDeslizar, pasivo);
    c.addEventListener("scrollend", alDetenerse, pasivo);
    c.addEventListener("pointerdown", soltar, pasivo);
    c.addEventListener("wheel", soltar, pasivo);
    window.addEventListener("resize", soltar);
    return () => {
      clearTimeout(espera.current);
      c.removeEventListener("scroll", alDeslizar);
      c.removeEventListener("scrollend", alDetenerse);
      c.removeEventListener("pointerdown", soltar);
      c.removeEventListener("wheel", soltar);
      window.removeEventListener("resize", soltar);
    };
  }, [paso, soltar, soltarEn]);

  // Si entra, sale o cambia de lugar una cama, el destino ya no es el mismo paciente.
  const orden = grupos.map((g) => g.clave).join("|");
  useLayoutEffect(() => {
    soltar();
  }, [orden, soltar]);

  const irA = (n: number) => {
    const c = ref.current;
    if (!c) return;
    const a = Math.max(0, Math.min(n, grupos.length - 1));
    destino.current = a;
    c.scrollTo({ left: a * paso(), behavior: quieto() ? "auto" : "smooth" });
    setIndice(a);
    soltarEn(SIN_ARRANCAR);
  };

  const actual = grupos[i];
  return (
    <div className="flex flex-col" data-carrusel="">
      <div
        ref={ref}
        role="region"
        aria-roledescription="carrusel"
        aria-label="Camas"
        className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-px-4 px-4 pt-0.5 pb-2 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {grupos.map((g, n) => (
          <section
            key={g.clave}
            data-tarjeta-cama={g.clave}
            data-grupo-hoy={g.paciente?.estanciaId}
            aria-roledescription="tarjeta"
            aria-label={`Cama ${g.paciente ? lugarDelPaciente(g.paciente) : ""}, ${n + 1} de ${grupos.length}`}
            style={alto ? { height: alto } : undefined}
            className="esquina-continua flex h-[34rem] shrink-0 grow-0 basis-[calc(100%-1.75rem)] snap-start snap-always flex-col overflow-hidden rounded-[1.5rem] bg-superficie"
          >
            <CabeceraGrupo g={g} extra={<EnlaceFicha g={g} />} />
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
              <CuerpoGrupo g={g} />
            </div>
          </section>
        ))}
      </div>
      {actual ? (
        <>
          <div className="mt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => irA(i - 1)}
              disabled={i === 0}
              aria-label="Cama anterior"
              className="boton-resorte inline-flex size-11 items-center justify-center rounded-full text-acento disabled:text-texto-cuaternario"
            >
              <Icono nombre="chevron-derecha" tamano={22} grosor={2.4} className="rotate-180" />
            </button>
            <p
              className="text-subencabezado text-texto-secundario tabular-nums"
              aria-live="polite"
              data-donde=""
            >
              Cama{" "}
              <b className="font-semibold text-texto">
                {actual.paciente ? lugarDelPaciente(actual.paciente) : ""}
              </b>{" "}
              · {i + 1} de {grupos.length}
            </p>
            <button
              type="button"
              onClick={() => irA(i + 1)}
              disabled={i === grupos.length - 1}
              aria-label="Cama siguiente"
              data-cama-siguiente=""
              className="boton-resorte inline-flex size-11 items-center justify-center rounded-full text-acento disabled:text-texto-cuaternario"
            >
              <Icono nombre="chevron-derecha" tamano={22} grosor={2.4} />
            </button>
          </div>
          <div className="flex flex-wrap justify-center" aria-label="Ir a una cama">
            {grupos.map((g, n) => (
              <button
                key={g.clave}
                type="button"
                onClick={() => irA(n)}
                aria-label={`Ir a cama ${g.paciente ? lugarDelPaciente(g.paciente) : ""}`}
                aria-current={n === i}
                className="inline-flex h-7 min-w-4 items-center justify-center px-1"
              >
                <i
                  aria-hidden="true"
                  className={clases(
                    "block h-1.5 rounded-full transition-[width,background-color] duration-(--duracion-rapida)",
                    n === i ? "w-4" : "w-1.5",
                    n === i ? "bg-acento-solido" : g.completo ? "bg-verde" : "bg-relleno-fuerte",
                  )}
                />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Celular, por tipo: una lista vertical de grupos que se pliegan. */
export function ListaPorTipo({ grupos }: { grupos: GrupoDeVista[] }) {
  const [plegadas, setPlegadas] = useState<ReadonlySet<string>>(() => new Set());
  return (
    <div className="flex flex-col gap-3" data-lista-por-tipo="">
      {grupos.map((g) => {
        const abierto = !plegadas.has(g.clave);
        return (
          <section
            key={g.clave}
            aria-label={g.titulo}
            data-grupo-hoy={g.clave}
            className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
          >
            <CabeceraGrupo
              g={g}
              abierto={abierto}
              alPlegar={() =>
                setPlegadas((s) => {
                  const n = new Set(s);
                  if (n.has(g.clave)) n.delete(g.clave);
                  else n.add(g.clave);
                  return n;
                })
              }
            />
            {abierto ? <CuerpoGrupo g={g} conPaciente /> : null}
          </section>
        );
      })}
    </div>
  );
}

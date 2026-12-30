"use client";

import { useLayoutEffect, useState } from "react";
import { useConsultaMedia } from "@/componentes/calendario/useConsultaMedia";
import { clases, Icono } from "@/componentes/ui";
import { useCarril, useLugarEnLista } from "@/componentes/ui/useCarril";
import { lugarDelPaciente } from "@/lib/dominio/pendientes-de-hoy";
import type { GrupoDeVista } from "@/lib/dominio/pendientes-vista";
import { BajoElDedo, useRecorrida } from "../../_piso/recien-movido";
import { CabeceraGrupo, CuerpoGrupo, EnlaceFicha } from "./GrupoPendientes";

/** Lo que se deja abajo de la tarjeta: el indicador, los puntos y la barra de pestañas. */
const RESERVA_ABAJO = 176;
const ALTO_MINIMO = 360;

/**
 * Celular, por cama: una tarjeta por cama que se desliza de izquierda a derecha (scroll-snap, la
 * siguiente asoma por la orilla) y se desplaza por dentro si tiene muchos pendientes. Abajo,
 * «Cama 302 · 2 de 7» con flechas y los puntos (verde: cama completa).
 */
export function Carrusel({ grupos: entran }: { grupos: GrupoDeVista[] }) {
  const [alto, setAlto] = useState<number | null>(null);

  // Lo que se pinta: con el dedo moviendo el carril, quien entra o sale espera a que se detenga; quitar
  // una tarjeta a medio deslizar se saltaba a otra (pedido 115).
  const claves = entran.map((g) => g.clave).join(" ");
  const [pintados, setPintados] = useState(entran);
  const mismas = pintados.map((g) => g.clave).join(" ") === claves;
  if (mismas && pintados !== entran) setPintados(entran);
  const porClave = new Map(entran.map((g) => [g.clave, g]));
  const grupos = mismas ? entran : pintados.map((g) => porClave.get(g.clave) ?? g);

  // Datos frescos con otras camas: se sigue en la MISMA cama, no en el mismo lugar de la lista.
  const { indice, lista, setIndice } = useLugarEnLista(
    grupos.map((g) => g.clave),
    () => 0,
  );
  const i = Math.max(0, Math.min(indice, grupos.length - 1));
  const {
    carril,
    irA: llevarA,
    alQuedarQuieto,
  } = useCarril({
    activo: true,
    lista,
    indice: i,
    alinear: "inicio",
    reducido: useConsultaMedia("(prefers-reduced-motion: reduce)") === true,
    setIndice,
  });

  const [vuelta, setVuelta] = useState(0);
  // Cuántas veces cambiaron las camas sin que nadie las escogiera.
  const [recorrida, setRecorrida] = useState(0);
  useLayoutEffect(() => {
    if (mismas) return;
    const dejar = alQuedarQuieto(() => setVuelta((v) => v + 1));
    if (dejar) return dejar;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende de si el carril se mueve
    setPintados(entran);
    setRecorrida((n) => n + 1);
  }, [mismas, entran, alQuedarQuieto, vuelta]);

  useLayoutEffect(() => {
    const medir = () => {
      const c = carril.current;
      if (!c) return;
      const arriba = c.getBoundingClientRect().top + window.scrollY;
      setAlto(Math.max(ALTO_MINIMO, Math.round(window.innerHeight - arriba - RESERVA_ABAJO)));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [carril]);

  const irA = (n: number) => llevarA(Math.max(0, Math.min(n, grupos.length - 1)));

  const actual = grupos[i];
  const cambios = { ajeno: recorrida, propio: actual?.clave ?? "", ocupado: false };
  // Las flechas no se mueven, pero llevan a otra cama si cambió la de al lado.
  const anterior = useRecorrida(grupos[i - 1]?.clave ?? "", cambios);
  const siguiente = useRecorrida(grupos[i + 1]?.clave ?? "", cambios);
  return (
    <div className="flex flex-col" data-carrusel="">
      <div
        ref={carril}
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
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain">
              <CuerpoGrupo g={g} />
            </div>
          </section>
        ))}
      </div>
      {actual ? (
        <BajoElDedo cambios={cambios} className="contents">
          <div className="mt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => anterior.ajeno() || irA(i - 1)}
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
              onClick={() => siguiente.ajeno() || irA(i + 1)}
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
        </BajoElDedo>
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

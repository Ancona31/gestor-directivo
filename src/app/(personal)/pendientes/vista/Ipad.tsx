"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import { lugarDelPaciente } from "@/lib/dominio/pendientes-de-hoy";
import type { GrupoDeVista, VistaPendientes } from "@/lib/dominio/pendientes-vista";
import {
  AvanceGrupo,
  CabeceraGrupo,
  CuerpoGrupo,
  DetalleGrupo,
  EnlaceFicha,
  InsigniaGrupo,
} from "./GrupoPendientes";

/**
 * iPad: dos paneles. A la izquierda las camas (o los tipos), con su avance; a la derecha los
 * pendientes de lo elegido, con áreas táctiles grandes y «Cama anterior / siguiente» al pie.
 */
export function DosPaneles({
  grupos,
  vista,
  pie,
}: {
  grupos: GrupoDeVista[];
  vista: VistaPendientes;
  /** Debajo de la lista de la izquierda (Egresados hoy). */
  pie?: ReactNode;
}) {
  const [elegidos, setElegidos] = useState<Record<VistaPendientes, string | null>>({
    cama: null,
    tipo: null,
  });
  const lista = useRef<HTMLElement>(null);
  const i = Math.max(
    0,
    grupos.findIndex((g) => g.clave === elegidos[vista]),
  );
  const g = grupos[i];
  const nombre = (x: GrupoDeVista | undefined) =>
    !x ? "" : x.paciente ? `Cama ${lugarDelPaciente(x.paciente)}` : x.titulo;
  const elegir = (clave: string, arriba = false) => {
    setElegidos((e) => ({ ...e, [vista]: clave }));
    if (arriba) window.scrollTo({ top: 0 });
  };

  // La elegida a la vista dentro de la lista de la izquierda.
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [g?.clave]);

  if (!g) return null;
  return (
    <div
      className="grid grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)] items-start gap-4 @max-[44rem]:grid-cols-[12.5rem_minmax(0,1fr)] @max-[44rem]:gap-3"
      data-dos-paneles=""
    >
      <nav
        ref={lista}
        aria-label={vista === "cama" ? "Camas" : "Tipos de pendiente"}
        className="sticky top-[calc(var(--zona-superior)+4rem)] flex max-h-[calc(100dvh-var(--zona-superior)-5rem)] flex-col overflow-y-auto overscroll-contain"
      >
        <p className="px-1.5 pb-1.5 text-pie text-texto-secundario">
          {grupos.length} {vista === "cama" ? (grupos.length === 1 ? "cama" : "camas") : "tipos"} ·
          toca para ver
        </p>
        <div className="esquina-continua flex flex-col gap-0.5 rounded-grupo bg-superficie p-1.5">
          {grupos.map((x) => {
            const actual = x.clave === g.clave;
            return (
              <button
                key={x.clave}
                type="button"
                onClick={() => elegir(x.clave)}
                aria-current={actual}
                data-elegir-grupo={x.clave}
                className={clases(
                  "boton-resorte grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[14px] px-2 py-2 text-left",
                  actual ? "bg-acento-suave" : "hover:bg-superficie-hundida",
                )}
              >
                <InsigniaGrupo g={x} />
                <span className="min-w-0">
                  <b
                    className={clases(
                      "block truncate text-subencabezado font-semibold",
                      actual ? "text-acento" : "text-texto",
                    )}
                  >
                    {x.titulo}
                  </b>
                  <span className="block truncate text-pie text-texto-secundario @max-[44rem]:hidden">
                    <DetalleGrupo g={x} />
                  </span>
                </span>
                <AvanceGrupo g={x} />
              </button>
            );
          })}
        </div>
        {pie}
      </nav>

      <section aria-label={nombre(g)} className="flex min-w-0 flex-col gap-3" data-panel-detalle="">
        <div
          className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
          data-grupo-hoy={g.paciente?.estanciaId ?? g.clave}
        >
          <CabeceraGrupo g={g} extra={<EnlaceFicha g={g} />} />
          <CuerpoGrupo key={g.clave} g={g} conPaciente={vista === "tipo"} />
        </div>
        <div className="flex items-center justify-between gap-3">
          {[grupos[i - 1], grupos[i + 1]].map((x, lado) =>
            x ? (
              <button
                key={lado}
                type="button"
                onClick={() => elegir(x.clave, true)}
                className={clases(
                  "boton-resorte inline-flex min-h-12 items-center gap-1 rounded-full bg-superficie px-4 text-subencabezado font-semibold text-acento shadow-[0_0_0_0.5px_var(--color-separador)]",
                  lado === 1 && "ml-auto",
                )}
              >
                {lado === 0 ? (
                  <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} className="rotate-180" />
                ) : null}
                {nombre(x)}
                {lado === 1 ? <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} /> : null}
              </button>
            ) : (
              <span key={lado} />
            ),
          )}
        </div>
      </section>
    </div>
  );
}

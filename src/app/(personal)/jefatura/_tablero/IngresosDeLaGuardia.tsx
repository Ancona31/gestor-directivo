"use client";

import { useRef, useState } from "react";
import { useEsTelefono } from "@/componentes/quirofano";
import { clases, EnlaceTransicion, Hoja, Icono, Popover } from "@/componentes/ui";
import { rutaFicha } from "@/lib/dominio/calendario-servicio/fuentes";
import {
  nombreGrupo,
  type GrupoDeIngresos,
  type IngresosDeLaGuardia as Ingresos,
} from "@/lib/dominio/calendario-servicio/ingresos";
import { diaSiguiente, HORA_CORTE_GUARDIA, textoDiaDeGuardia } from "@/lib/dominio/corte-guardia";

const TITULO = "Ingresos de la guardia";

/**
 * Cifra «Ingresos de la guardia» (Ángel, 18 dic): los de la guardia previa (la que entregó en el
 * último cambio de guardia) y los de la guardia actual. Un toque abre la lista de cada una: cama,
 * nombre, diagnóstico y hora de ingreso, con enlace a la ficha en Piso. Popover junto a la cifra en
 * pantallas anchas; hoja desde abajo en el teléfono.
 */
export function IngresosDeLaGuardia({ ingresos }: { ingresos: Ingresos | null }) {
  const telefono = useEsTelefono();
  const [abierto, setAbierto] = useState(false);
  const ancla = useRef<HTMLButtonElement>(null);
  const p = ingresos?.previa;
  const a = ingresos?.actual;
  const etiqueta = ingresos
    ? `${TITULO}: ${nombreGrupo(ingresos.previa, "previa")} (previa) ${ingresos.previa.lista.length}, ${nombreGrupo(ingresos.actual, "actual")} (actual) ${ingresos.actual.lista.length}. Ver la lista`
    : `${TITULO}: no se pudo leer`;
  const lista = ingresos ? <Lista ingresos={ingresos} /> : null;
  return (
    <>
      <button
        ref={ancla}
        type="button"
        data-kpi="ingresos"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={etiqueta}
        disabled={!ingresos}
        onClick={() => setAbierto(!abierto)}
        className="esquina-continua flex min-w-0 flex-col gap-px rounded-[13px] bg-superficie px-[11px] py-1.5 text-left shadow-tarjeta transition-transform duration-100 active:scale-[0.985] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco motion-reduce:transition-none"
      >
        <span className="flex items-center gap-[5px] text-[0.71875rem]/[1.2] text-texto-secundario">
          <i
            aria-hidden="true"
            className="inline-block size-[7px] shrink-0 rounded-[2px]"
            style={{ background: "var(--color-sistema-azul)" }}
          />
          {TITULO}
        </span>
        {p && a ? (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
            <Par n={p.lista.length} quien={p.guardia} cual="previa" />
            <Par n={a.lista.length} quien={a.guardia} cual="actual" />
          </span>
        ) : (
          <span className="flex items-baseline gap-x-1.5">
            <span className="text-[1.3125rem]/[1.15] font-bold text-texto-terciario">—</span>
            <span className="text-[0.71875rem]/[1.25] text-texto-secundario">No se pudo leer</span>
          </span>
        )}
      </button>
      {telefono ? (
        <Hoja
          abierto={abierto && !!ingresos}
          alCerrar={() => setAbierto(false)}
          titulo={TITULO}
          tamano="chico"
          detentes={["media", "completa"]}
        >
          <div className="px-4 pb-4">{lista}</div>
        </Hoja>
      ) : (
        <Popover
          abierto={abierto && !!ingresos}
          alCerrar={() => setAbierto(false)}
          ancla={ancla}
          ancho={380}
          velo="ninguno"
          aria-label={TITULO}
          className="rounded-[1.125rem] px-3.5 py-3"
        >
          <div className="max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain">
            <b className="text-[1rem]/[1.25] font-bold tracking-[-0.025em] text-texto">{TITULO}</b>
            {lista}
          </div>
        </Popover>
      )}
    </>
  );
}

function Par({ n, quien, cual }: { n: number; quien: string | null; cual: "previa" | "actual" }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1">
      <span className="text-[1.3125rem]/[1.15] font-bold tracking-[-0.035em] text-texto tabular-nums">
        {n}
      </span>
      <span className="text-[0.71875rem]/[1.25] whitespace-nowrap text-texto-secundario">
        {quien ? `${quien} · ${cual}` : cual}
      </span>
    </span>
  );
}

function Lista({ ingresos }: { ingresos: Ingresos }) {
  return (
    <div data-ingresos-guardia="" className="flex flex-col gap-3 pt-1">
      <Grupo g={ingresos.previa} cual="previa" />
      <Grupo g={ingresos.actual} cual="actual" />
    </div>
  );
}

function Grupo({ g, cual }: { g: GrupoDeIngresos; cual: "previa" | "actual" }) {
  const rango =
    cual === "previa"
      ? `${textoDiaDeGuardia(g.dia)} ${HORA_CORTE_GUARDIA} a ${textoDiaDeGuardia(diaSiguiente(g.dia))} ${HORA_CORTE_GUARDIA}`
      : `desde ${textoDiaDeGuardia(g.dia)} ${HORA_CORTE_GUARDIA}`;
  return (
    <section data-grupo-ingresos={cual} aria-label={`${nombreGrupo(g, cual)}, ${cual}`}>
      <h3 className="flex flex-wrap items-baseline gap-x-1.5 border-b border-separador pb-1 text-[0.84375rem] font-bold tracking-[-0.02em] text-texto">
        {nombreGrupo(g, cual)}
        {g.guardia ? <span className="font-semibold text-texto-secundario">· {cual}</span> : null}
        <span className="text-[0.75rem] font-medium text-texto-terciario">
          {rango} · {g.lista.length} {g.lista.length === 1 ? "ingreso" : "ingresos"}
        </span>
      </h3>
      {g.lista.length ? (
        <ul role="list" className="list-none pl-0">
          {g.lista.map((i) => (
            <li key={i.estanciaId} className="border-b border-separador last:border-b-0">
              <EnlaceTransicion
                href={rutaFicha(i.estanciaId)}
                transicion="avanzar"
                data-ingreso={i.estanciaId}
                className="grid min-h-11 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-2 py-1.5 text-left active:bg-relleno"
              >
                <span
                  className={clases(
                    "text-[0.8125rem] font-semibold tabular-nums",
                    i.cama ? "text-texto" : "text-texto-terciario",
                  )}
                >
                  {i.cama ?? "Sin cama"}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-[0.875rem]/[1.3] font-semibold text-texto">
                    {i.nombre}
                  </b>
                  <span className="text-[0.78125rem]/[1.3] [overflow-wrap:anywhere] text-texto-secundario">
                    {i.diagnostico}
                    {i.egresado ? " · egresó" : ""}
                  </span>
                </span>
                <span className="flex items-center gap-0.5 text-[0.78125rem] text-texto-secundario tabular-nums">
                  {i.hora}
                  <Icono nombre="chevron-derecha" tamano={12} grosor={2.4} />
                </span>
              </EnlaceTransicion>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-[0.8125rem] text-texto-terciario">Sin ingresos</p>
      )}
    </section>
  );
}

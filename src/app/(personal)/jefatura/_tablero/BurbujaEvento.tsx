"use client";

import type { RefObject } from "react";
import { clases, EnlaceTransicion, Hoja, Icono, Popover } from "@/componentes/ui";
import type { EventoCalendario } from "@/lib/dominio/calendario-servicio/evento";
import { COLOR_PASTILLA } from "./estilos";

/**
 * La burbuja de un evento (la misma para todos): popover junto a la pastilla en pantallas anchas
 * y hoja desde abajo en el teléfono. Escape o tocar fuera la cierran y el foco vuelve a la
 * pastilla. Resumen y un enlace a la pantalla real del dato.
 */
export function BurbujaEvento({
  evento,
  ancla,
  telefono,
  alCerrar,
}: {
  evento: EventoCalendario | null;
  ancla: RefObject<HTMLElement | null>;
  telefono: boolean;
  alCerrar: () => void;
}) {
  if (telefono)
    return (
      <Hoja
        abierto={!!evento}
        alCerrar={alCerrar}
        titulo={evento?.burbuja.titulo ?? ""}
        tamano="chico"
        detentes={["media", "completa"]}
        tituloLargo
      >
        {evento ? <Cuerpo e={evento} conTitulo={false} /> : null}
      </Hoja>
    );
  return (
    <Popover
      abierto={!!evento}
      alCerrar={alCerrar}
      ancla={ancla}
      ancho={320}
      velo="ninguno"
      alAbrir={(panel) =>
        panel.querySelector<HTMLElement>("a[href],button")?.focus({ preventScroll: true })
      }
      aria-label={evento?.burbuja.titulo ?? "Resumen del evento"}
      className="rounded-[1.125rem] px-3.5 py-3"
    >
      {evento ? <Cuerpo e={evento} /> : null}
    </Popover>
  );
}

function Cuerpo({ e, conTitulo = true }: { e: EventoCalendario; conTitulo?: boolean }) {
  const b = e.burbuja;
  return (
    <div data-burbuja-evento={e.id} className="flex flex-col gap-0.5 text-texto">
      <span className="flex flex-wrap items-center gap-2">
        <span
          className={clases(
            "rounded-[6px] border border-transparent px-[7px] py-0.5 text-[0.71875rem] font-bold",
            COLOR_PASTILLA[e.estado],
          )}
        >
          {b.rotulo}
        </span>
        {b.lugar ? (
          <span className="text-[0.78125rem] font-semibold text-texto-secundario tabular-nums">
            {b.lugar}
          </span>
        ) : null}
      </span>
      {conTitulo || e.tachado ? (
        <b
          className={clases(
            "mt-1.5 text-[1rem]/[1.25] font-bold tracking-[-0.025em]",
            e.tachado && "line-through decoration-rojo",
          )}
        >
          {b.titulo}
        </b>
      ) : null}
      {b.lineas.map((l) => (
        <span key={l} className="text-[0.84375rem]/[1.4] text-texto-secundario">
          {l}
        </span>
      ))}
      {b.nota ? (
        <span
          className={clases(
            "mt-2 rounded-[9px] px-2.5 py-1.5 text-[0.8125rem]/[1.35]",
            b.nota.tono === "naranja" ? "bg-naranja-suave" : "bg-relleno",
          )}
        >
          <em
            className={clases(
              "mr-1 text-[0.6875rem] font-bold tracking-[0.03em] uppercase not-italic",
              b.nota.tono === "naranja" ? "text-naranja-texto" : "text-texto-secundario",
            )}
          >
            {b.nota.rotulo}
          </em>
          {b.nota.texto}
        </span>
      ) : null}
      {b.soloTu ? (
        <span className="mt-1 text-[0.78125rem] text-texto-secundario">
          El motivo solo lo ves tú.
        </span>
      ) : null}
      {e.enlace ? (
        <EnlaceTransicion
          href={e.enlace.href}
          transicion="avanzar"
          data-abrir-en=""
          className="mt-2 inline-flex min-h-[30px] items-center gap-0.5 self-end text-[0.875rem] font-semibold text-acento"
        >
          {e.enlace.texto}
          <Icono nombre="chevron-derecha" tamano={13} grosor={2.6} />
        </EnlaceTransicion>
      ) : null}
    </div>
  );
}

"use client";

import { clases, Icono } from "@/componentes/ui";
import { nombreBreve } from "@/lib/dominio/agenda-calendario";
import { aLasSiete } from "@/lib/dominio/plantilla";
import { TOQUE } from "../accesos/AutorizarResidente";
import type { GuardiaCatalogo, PersonaFicha } from "../datos";

/** La que tendrá cuando valga el cambio: con ella se compara lo que se toca. */
const suya = (p: PersonaFicha) => p.proximaGuardia ?? p.guardia;

/** La letra de su guardia, editable (maqueta del pedido 120); «Elegir», si no tiene. Abre las letras. */
export function LetraDeGuardia({
  persona: p,
  abierta,
  controla,
  alAlternar,
}: {
  persona: PersonaFicha;
  abierta: boolean;
  /** id de `LetrasDeGuardia`. */
  controla: string;
  alAlternar: () => void;
}) {
  const g = p.guardia ?? p.proximaGuardia;
  return (
    <button
      type="button"
      onClick={alAlternar}
      aria-expanded={abierta}
      aria-controls={abierta ? controla : undefined}
      aria-label={`Guardia de ${p.nombre}: ${g?.nombre ?? "sin guardia"}. Cambiar`}
      className={clases(
        TOQUE,
        "max-w-28 min-w-12 shrink-0 gap-1 px-3",
        g ? "bg-relleno text-texto" : "bg-naranja-suave text-naranja-texto",
      )}
    >
      <span className="truncate">{g?.nombre ?? "Elegir"}</span>
      <Icono nombre="chevron-abajo" tamano={14} grosor={2.4} className="shrink-0" />
    </button>
  );
}

/** Las letras del servicio, bajo la persona: tocar una la cambia, sin «Guardar». Dice desde cuándo vale. */
export function LetrasDeGuardia({
  id,
  persona: p,
  guardias,
  relevo,
  hoy,
  ocupado,
  alElegir,
  alCerrar,
}: {
  id: string;
  persona: PersonaFicha;
  guardias: readonly GuardiaCatalogo[];
  /** Las 07:00 siguientes caen en este día. */
  relevo: string;
  hoy: string;
  ocupado: boolean;
  alElegir: (guardiaId: string) => void;
  alCerrar: () => void;
}) {
  const desde = p.inicioRotacion && p.inicioRotacion > relevo ? p.inicioRotacion : relevo;
  const actual = suya(p)?.id;
  const activas = guardias.filter((g) => g.activa);
  return (
    <div id={id} className="flex flex-col gap-2 px-3 pt-1 pb-3" data-letras-de={p.id}>
      <p id={`${id}-texto`} className="text-pie text-texto-secundario">
        {activas.length
          ? `Guardia de ${nombreBreve(p.nombre)}. El cambio vale desde ${aLasSiete(desde, hoy)}.`
          : "Aún no hay guardias: créalas en «Guardias y rotación»."}
      </p>
      <div role="group" aria-labelledby={`${id}-texto`} className="flex flex-wrap gap-1.5">
        {activas.map((g) => (
          <button
            key={g.id}
            type="button"
            disabled={ocupado}
            aria-pressed={g.id === actual}
            onClick={() => (g.id === actual ? alCerrar() : alElegir(g.id))}
            className={clases(
              TOQUE,
              "min-w-12 px-3",
              g.id === actual ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto",
            )}
          >
            {g.nombre}
          </button>
        ))}
      </div>
    </div>
  );
}

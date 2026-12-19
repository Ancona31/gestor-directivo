"use client";

import type { ReactNode } from "react";
import { clases } from "@/componentes/ui";
import { ChipServicio } from "../ChipServicio";
import { IconoServicio } from "../iconos/IconoServicio";
import {
  ESTADO_COMPROMISO,
  lugarDeCompromiso,
  type CompromisoJunta,
} from "@/lib/dominio/quirofano/mesa/junta";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";

/**
 * Piezas comunes de los compromisos de la mesa (P3): el filtro en cápsula con su contador, el
 * servicio de apoyo con su icono y la fila de un compromiso (qué, de qué cirugía, dónde, para
 * cuándo). Poco texto a simple vista; todo da vuelta, nada se recorta ni se encima.
 */

export function FiltroCapsula({
  activo,
  cuenta,
  desactivado,
  alTocar,
  children,
  datos,
}: {
  activo: boolean;
  cuenta?: number;
  desactivado?: boolean;
  alTocar: () => void;
  children: ReactNode;
  datos?: Record<`data-${string}`, string>;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      disabled={desactivado}
      onClick={alTocar}
      {...datos}
      className={clases(
        "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-pie font-semibold transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-40",
        activo
          ? "bg-texto text-fondo"
          : "bg-superficie text-texto shadow-[inset_0_0_0_0.5px_var(--color-separador)]",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">{children}</span>
      {cuenta !== undefined ? (
        <b
          className={clases(
            "font-bold tabular-nums",
            activo ? "text-fondo/75" : "text-texto-terciario",
          )}
        >
          {cuenta}
        </b>
      ) : null}
    </button>
  );
}

/** El servicio de apoyo: su icono (si tiene) y su nombre. */
export function ServicioApoyo({
  servicio,
  tamano = 16,
  className,
}: {
  servicio: ServicioMesa | null;
  tamano?: number;
  className?: string;
}) {
  if (!servicio) return <span className={className}>Servicio quitado</span>;
  return (
    <span className={clases("inline-flex min-w-0 items-center gap-1.5", className)}>
      <IconoServicio
        icono={servicio.icono}
        tamano={tamano}
        etiqueta={servicio.nombre}
        className="shrink-0"
      />
      <span className="[overflow-wrap:anywhere]">{servicio.nombre}</span>
    </span>
  );
}

const TONO_ESTADO: Record<CompromisoJunta["estado"], string> = {
  pendiente: "text-texto-terciario",
  cumplido: "text-verde-texto",
  no_cumplido: "text-rojo-texto",
};

/** Quién tiene la cirugía, en una línea que da vuelta: chip · iniciales · edad · código complemento. */
export function CirugiaCompromiso({
  k,
  servicios,
}: {
  k: CompromisoJunta;
  servicios: Map<string, ServicioMesa>;
}) {
  const c = k.cirugia;
  if (!c) return <span className="text-texto-terciario">General · sin cirugía</span>;
  const s = servicios.get(c.servicioHospitalId);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      {s ? (
        <span className="shrink-0">
          <ChipServicio servicio={s} tamano="semana" />
        </span>
      ) : null}
      <b className="font-semibold text-texto">
        {c.paciente.iniciales}
        {c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}
      </b>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {c.codigo ? <b className="mr-1 font-semibold tabular-nums">{c.codigo}</b> : null}
        {c.complemento}
      </span>
    </span>
  );
}

/** Lugar, para cuándo y persona: «Sala 1 · mié 13 · TM · para mié 13 · Q. F. B. Nora Ek». */
export function detalleCompromiso(k: CompromisoJunta): string {
  const lugar = lugarDeCompromiso(k);
  return [
    k.cirugia?.liberada ? "cirugía liberada" : lugar,
    `para ${diaCorto(k.paraFecha)}`,
    k.responsablePersona,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function FilaCompromiso({
  k,
  servicios,
  conResponsable,
  alTocar,
  derecha,
}: {
  k: CompromisoJunta;
  servicios: Map<string, ServicioMesa>;
  /** Muestra el servicio responsable (cuando la lista no está agrupada por él). */
  conResponsable?: boolean;
  /** Abre la cirugía. */
  alTocar?: () => void;
  /** En lugar del estado (p. ej. cumplido / no cumplido). */
  derecha?: ReactNode;
}) {
  const cuerpo = (
    <>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        {conResponsable ? (
          <ServicioApoyo
            servicio={servicios.get(k.responsableServicioHospitalId) ?? null}
            tamano={14}
            className="rounded-full bg-relleno px-2 py-0.5 text-leyenda font-semibold text-texto"
          />
        ) : null}
        <b className="min-w-0 text-subencabezado font-semibold [overflow-wrap:anywhere]">
          {k.texto}
        </b>
      </span>
      <span className="text-pie text-texto-secundario">
        <CirugiaCompromiso k={k} servicios={servicios} />
      </span>
      <span className="text-leyenda text-texto-terciario [overflow-wrap:anywhere]">
        {detalleCompromiso(k)}
      </span>
    </>
  );
  return (
    <div
      className="flex items-start gap-3 px-4 py-3 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]"
      data-compromiso={k.id}
      data-estado={k.estado}
    >
      {alTocar ? (
        <button
          type="button"
          onClick={alTocar}
          className="flex min-w-0 flex-1 flex-col gap-1 rounded-lg text-left active:opacity-60"
          aria-label={`${k.texto}: ver la cirugía`}
        >
          {cuerpo}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-1">{cuerpo}</div>
      )}
      <span className="shrink-0 pt-0.5">
        {derecha ?? (
          <span className={clases("text-leyenda font-semibold", TONO_ESTADO[k.estado])}>
            {ESTADO_COMPROMISO[k.estado]}
          </span>
        )}
      </span>
    </div>
  );
}

/** Tarjeta que agrupa filas (lista de iOS). */
export function GrupoTarjeta({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[18px] bg-superficie shadow-[0_0_0_0.5px_var(--color-separador)]">
      {children}
    </div>
  );
}

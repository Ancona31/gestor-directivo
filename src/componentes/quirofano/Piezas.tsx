"use client";

import type { ReactNode } from "react";
import { BurbujaIcono, Icono } from "@/componentes/ui";
import { pildoraIncapacidad, type Incapacidad } from "@/lib/dominio/quirofano/incapacidad";
import {
  esRhNegativo,
  textoSangre,
  tipoVisible,
  type Sangre,
} from "@/lib/dominio/quirofano/sangre";
import type { MaterialVista } from "@/lib/dominio/quirofano/tablero/tipos";

/** Caja (material de osteosíntesis). No existe en el juego de íconos del sistema. */
export function IconoCaja({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </svg>
  );
}

export type TonoIcono = "rojo" | "naranja" | "verde" | "amarillo";

/**
 * Icono sin texto con su burbuja (regla: toda icono sin texto lleva burbuja). Va dentro de una
 * tarjeta o renglón que ya es un control: el toque en el icono abre su burbuja y no el detalle.
 */
export function IconoConBurbuja({
  titulo,
  texto,
  tono,
  children,
}: {
  titulo: string;
  texto?: string;
  tono?: TonoIcono;
  children: ReactNode;
}) {
  return (
    <BurbujaIcono titulo={titulo} texto={texto} dentroDeControl retardo={150}>
      <span
        className="qx-mi"
        data-tono={tono}
        role="img"
        aria-label={texto ? `${titulo}: ${texto}` : titulo}
      >
        {children}
      </span>
    </BurbujaIcono>
  );
}

const ESTADO_MATERIAL = {
  solicitado: "Solicitado",
  confirmado: "Confirmado",
  sin_existencia: "Sin existencia",
} as const;

export function textoMaterial(m: MaterialVista): string {
  return `${m.nombre} · ${ESTADO_MATERIAL[m.estado].toLowerCase()}`;
}

export function tonoMaterial(m: MaterialVista): TonoIcono {
  return m.estado === "confirmado" ? "verde" : m.estado === "sin_existencia" ? "rojo" : "naranja";
}

export function IconoMaterial({ material }: { material: MaterialVista }) {
  return (
    <IconoConBurbuja
      titulo="Material"
      texto={textoMaterial(material)}
      tono={tonoMaterial(material)}
    >
      <IconoCaja />
    </IconoConBurbuja>
  );
}

/** Píldora del material: «Confirmado» en verde, «Solicitado» en naranja, «Sin existencia» en rojo. */
export function PildoraMaterial({ material }: { material: MaterialVista }) {
  const tono = tonoMaterial(material);
  return (
    <span className="qx-pl" data-tono={tono}>
      {material.estado === "confirmado" ? <Icono nombre="cheque" /> : null}
      {material.estado === "sin_existencia" ? <Icono nombre="cruz" /> : null}
      {ESTADO_MATERIAL[material.estado]}
    </span>
  );
}

/** «2 · O−»: paquetes y tipo, con burbuja. */
export function SangreCorta({ sangre }: { sangre: Sangre }) {
  const rh =
    sangre.tipo === "sin_tipificar" ? "sin" : esRhNegativo(sangre.tipo) ? "negativo" : undefined;
  const t = textoSangre(sangre);
  return (
    <BurbujaIcono titulo="Sangre" texto={t.replace(/^Sangre: /, "")} dentroDeControl retardo={150}>
      <span className="qx-sg" data-rh={rh} role="img" aria-label={t}>
        <Icono nombre="gota" />
        {sangre.paquetes}
        <span aria-hidden="true"> · </span>
        <b>{tipoVisible(sangre.tipo)}</b>
      </span>
    </BurbujaIcono>
  );
}

/** «RT» o «EG» con su color; roja si pasa de 100 días. Los días, en la burbuja (o a la vista). */
export function PildoraIncapacidad({
  incapacidad,
  hoy,
  umbral,
  conDias = false,
}: {
  incapacidad: Incapacidad | null | undefined;
  hoy: string;
  umbral?: number;
  conDias?: boolean;
}) {
  const p = pildoraIncapacidad(incapacidad, hoy, umbral);
  if (!p)
    return (
      <BurbujaIcono titulo="Sin incapacidad" dentroDeControl retardo={150}>
        <span className="qx-pl" data-tono="nada" role="img" aria-label="Sin incapacidad">
          –
        </span>
      </BurbujaIcono>
    );
  return (
    <BurbujaIcono titulo="Incapacidad" texto={p.descripcion} dentroDeControl retardo={150}>
      <span
        className="qx-pl"
        data-tono={p.tono}
        role="img"
        aria-label={`Incapacidad: ${p.descripcion}`}
        data-incapacidad={p.texto}
      >
        {p.texto}
        {conDias ? <span className="qx-dn">{p.dias}</span> : null}
      </span>
    </BurbujaIcono>
  );
}

/** Fila «clave: valor» de la lista de ajustes. */
export function Fila({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="qx-set" data-fila="">
      <span className="qx-k">{k}</span>
      <span className="qx-v">{children}</span>
    </div>
  );
}

/** Bloque de resultado o aviso (verde, naranja, rojo, gris). */
export function Resultado({
  tono,
  titulo,
  children,
  icono,
}: {
  tono: "ok" | "aviso" | "mal" | "gris";
  titulo: ReactNode;
  children?: ReactNode;
  icono?: "cheque" | "atencion" | "cruz" | "reloj" | "candado" | "pausa" | "columnas" | "lapiz";
}) {
  const ic =
    icono ??
    (tono === "ok" ? "cheque" : tono === "mal" ? "cruz" : tono === "gris" ? "reloj" : "atencion");
  return (
    <div className="qx-res" data-tono={tono}>
      <Icono nombre={ic} />
      <div>
        <b>{titulo}</b>
        {children ? <small>{children}</small> : null}
      </div>
    </div>
  );
}

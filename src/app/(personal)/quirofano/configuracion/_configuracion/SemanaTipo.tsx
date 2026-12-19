"use client";

import { useRef, useState } from "react";
import { Popover } from "@/componentes/ui";
import { Desplazable } from "@/componentes/quirofano/Desplazable";
import { DIAS_SEMANA, DIAS_SEMANA_CORTOS, mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  opcionesDeCasilla,
  semanaVista,
  type CasillaVista,
  type OpcionTramo,
} from "@/lib/dominio/quirofano/pantalla-configuracion";
import type { ServicioHospital } from "@/lib/dominio/quirofano/servicios-hospital";
import { NOMBRE_TURNO, type HorarioTurno } from "@/lib/dominio/quirofano/tiempo";
import type { CasillaSemana, SalaConfig } from "@/lib/dominio/quirofano/tramos";
import { MarcaTramo, estiloServicio, nombreTramo } from "./Piezas";

/** Lunes (1) a domingo (7) en llano; `DIAS_SEMANA` empieza en domingo. */
const DIA = (iso: number) => mayuscula(DIAS_SEMANA[iso % 7]);
const DIA_CORTO = (iso: number) => mayuscula(DIAS_SEMANA_CORTOS[iso % 7]);

/**
 * Semana tipo de una sala (maqueta `sa-rg`): turnos en renglones, lunes a domingo en columnas con
 * ancho seguro (no se comprimen: si no caben, la rejilla se desplaza de lado por dentro, con la
 * columna de turnos fija y la barra visible solo al desplazar). Tocar un turno abierto abre su
 * menú: «Colegiada» o un servicio de los que admite la sala. La sala fija no tiene menú (es toda de
 * su servicio); lo rayado («Sin turno») es un turno que la sala no abre: se abre o se cierra en la
 * rejilla de Colegiada, no aquí (un solo lugar por regla, 1187).
 */
export function SemanaTipo({
  sala,
  servicios,
  turnos,
  deshabilitada,
  alElegir,
}: {
  sala: SalaConfig;
  servicios: readonly ServicioHospital[];
  turnos: readonly HorarioTurno[];
  deshabilitada: boolean;
  alElegir: (c: CasillaSemana) => void;
}) {
  const filas = semanaVista(sala);
  const porId = new Map(servicios.map((s) => [s.id, s]));
  const [abierta, setAbierta] = useState<CasillaVista | null>(null);
  const ancla = useRef<HTMLButtonElement | null>(null);
  const opciones = opcionesDeCasilla(sala, servicios);

  function elegir(o: OpcionTramo) {
    if (!abierta) return;
    const c: CasillaSemana = {
      dia: abierta.dia,
      turno: abierta.turno,
      asignacion:
        o.valor === "servicio" ? "servicio" : o.valor === "colegiada" ? "colegiada" : "sin_turno",
      servicioHospitalId: o.valor === "servicio" ? o.servicioHospitalId : null,
    };
    setAbierta(null);
    ancla.current?.focus();
    if (
      c.asignacion !== abierta.asignacion ||
      (c.servicioHospitalId ?? null) !== (abierta.servicioHospitalId ?? null)
    )
      alElegir(c);
  }

  return (
    <>
      <Desplazable
        fija={96}
        className="cq-rejilla-caja"
        aria-label={`Semana tipo de ${sala.nombre}`}
      >
        <div className="cq-rejilla" role="group" aria-label={`Semana tipo de ${sala.nombre}`}>
          <div className="th" aria-hidden="true" />
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <div key={d} className="dh">
              {DIA_CORTO(d)}
              {d >= 6 ? <small>fin de semana</small> : null}
            </div>
          ))}
          {filas.map((fila, i) => {
            const horario = turnos[i];
            return [
              <div key={`t${i}`} className="th">
                {NOMBRE_TURNO[fila[0].turno]}
                {horario ? (
                  <small>
                    {horario.inicio}–{horario.fin}
                  </small>
                ) : null}
              </div>,
              ...fila.map((c) => {
                const sv = c.servicioHospitalId ? porId.get(c.servicioHospitalId) : null;
                const nombre = c.apagada ? "Sin turno" : nombreTramo(c.asignacion, sv);
                const etiqueta = `${DIA(c.dia)}, ${NOMBRE_TURNO[c.turno].toLowerCase()}: ${nombre}${
                  c.apagada ? " (la sala no abre este turno; se abre en Colegiada)" : ""
                }`;
                const dentro = (
                  <>
                    <MarcaTramo asignacion={c.apagada ? "sin_turno" : c.asignacion} servicio={sv} />
                    <span className="nm">
                      {c.apagada
                        ? "Sin turno"
                        : c.asignacion === "servicio"
                          ? (sv?.nombre ?? "")
                          : nombre}
                    </span>
                  </>
                );
                const comun = {
                  className: "cq-celda",
                  "data-asignacion": c.apagada ? undefined : c.asignacion,
                  "data-apagada": c.apagada ? "" : undefined,
                  "data-casilla": `${c.dia}-${c.turno}`,
                  style: c.asignacion === "servicio" ? estiloServicio(sv) : undefined,
                };
                if (c.apagada || sala.fija || deshabilitada)
                  return (
                    <div key={`${c.dia}-${c.turno}`} {...comun} role="note" aria-label={etiqueta}>
                      {dentro}
                    </div>
                  );
                const esta = abierta?.dia === c.dia && abierta?.turno === c.turno;
                return (
                  <button
                    key={`${c.dia}-${c.turno}`}
                    type="button"
                    {...comun}
                    aria-haspopup="menu"
                    aria-expanded={esta}
                    aria-label={etiqueta}
                    onClick={(e) => {
                      ancla.current = e.currentTarget;
                      setAbierta(esta ? null : c);
                    }}
                  >
                    {dentro}
                  </button>
                );
              }),
            ];
          })}
        </div>
      </Desplazable>
      <Popover
        abierto={abierta !== null}
        alCerrar={() => setAbierta(null)}
        ancla={ancla}
        ancho={260}
        role="menu"
        aria-label={
          abierta ? `${DIA(abierta.dia)}, ${NOMBRE_TURNO[abierta.turno].toLowerCase()}` : "Casilla"
        }
        className="rounded-[1.125rem]"
      >
        {abierta ? (
          <div className="cq-menu-casilla">
            <p>
              {DIA(abierta.dia)} · {NOMBRE_TURNO[abierta.turno]}
            </p>
            {opciones.map((o) => {
              const sv = o.valor === "servicio" ? porId.get(o.servicioHospitalId) : null;
              const marcada =
                o.valor === "servicio"
                  ? abierta.asignacion === "servicio" &&
                    abierta.servicioHospitalId === o.servicioHospitalId
                  : abierta.asignacion === o.valor;
              return (
                <button
                  key={o.valor === "servicio" ? o.servicioHospitalId : o.valor}
                  type="button"
                  role="menuitemradio"
                  aria-checked={marcada}
                  onClick={() => elegir(o)}
                >
                  <MarcaTramo
                    asignacion={o.valor === "servicio" ? "servicio" : o.valor}
                    servicio={sv}
                  />
                  <span>{nombreTramo(o.valor === "servicio" ? "servicio" : o.valor, sv)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </Popover>
    </>
  );
}

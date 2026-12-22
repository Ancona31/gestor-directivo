"use client";

import { IconoTurnoCompleto } from "../TiempoDeSala";
import { useState, type CSSProperties } from "react";
import { Hoja, Icono, Interruptor } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  EspacioMesa,
  ItemCola,
  LecturaMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { IconoServicio } from "../iconos/IconoServicio";
import {
  colaPara,
  duracionDe,
  encaje,
  faltaDe,
  servicioDe,
  textoDuracion,
  textoEncaje,
  turnoVacio,
} from "./logica";

export interface DestinoCola {
  t: TurnoMesa;
  e: EspacioMesa;
  salaNombre: string;
}

/**
 * «Elige la cirugía» (tocar «+»): la cola de su servicio en un paso. Cada cirugía dice si cabe en
 * ese espacio (con su horario) o cuánto se pasaría; la que no tiene protocolo sale deshabilitada
 * con «Falta: …». Arriba, «Turno completo» si el turno está vacío. El moderador ve la de todos los
 * servicios que la sala admite y puede pasarse (lo confirma después).
 */
export function HojaColaTelefono({
  lectura,
  cola,
  destino,
  error,
  ocupado,
  alElegir,
  alCerrar,
}: {
  lectura: LecturaMesa;
  cola: ItemCola[];
  destino: DestinoCola | null;
  error: string | null;
  ocupado: boolean;
  alElegir: (item: ItemCola, completo: boolean) => void;
  alCerrar: () => void;
}) {
  const [completo, setCompleto] = useState(false);
  const n = lectura.reglas.espaciosPorTurno;
  const t = destino?.t ?? null;
  const e = destino?.e ?? null;
  const moderador = lectura.rol === "moderador";
  const items = colaPara(lectura, cola, t, e?.espacio ?? null);
  const ofreceCompleto = !!t && !!e && !e.extra && turnoVacio(t);
  const usarCompleto = ofreceCompleto && completo;
  const mio = servicioDe(lectura, lectura.miServicioHospitalId);
  return (
    <Hoja
      abierto={!!destino}
      alCerrar={() => {
        setCompleto(false);
        alCerrar();
      }}
      titulo={moderador || !mio ? "Elige la cirugía" : `Cola de ${mio.nombre}`}
      descripcion={
        t && e && destino
          ? lugarTexto(
              destino.salaNombre,
              t.fecha,
              t.turno,
              t.jornada,
              usarCompleto ? null : e.espacio,
              e.extra,
              usarCompleto,
            )
          : undefined
      }
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      {t && e ? (
        <div className="mt-hoja" data-hoja-cola="">
          {error ? (
            <p className="mt-aviso" data-tono="error" role="alert">
              {error}
            </p>
          ) : null}
          {ofreceCompleto ? (
            <div className="mt-op">
              <IconoTurnoCompleto activo={completo} n={n} />
              <Interruptor
                className="flex-1"
                etiqueta="Turno completo"
                descripcion={`Junta los ${n} espacios en uno, para una cirugía larga`}
                checked={completo}
                onChange={(ev) => setCompleto(ev.currentTarget.checked)}
              />
            </div>
          ) : null}
          <p className="mt-quedan">
            <Icono nombre="reloj" tamano={15} />
            <span>
              Quedan <b>{textoQuedan(t.quedanMin)}</b> · aprovechable {hhmm(t.horario.P)}–
              {hhmm(t.horario.F)}
            </span>
          </p>
          {items.length === 0 ? (
            <p className="mt-calma">
              {!moderador
                ? "No tienes cirugías en cola."
                : cola.length
                  ? "Las cirugías en cola son de servicios que esta sala no admite ese turno (se cambia en la configuración de la colegiada)."
                  : "No hay cirugías en la cola de ningún servicio."}
            </p>
          ) : null}
          {items.map((i) => {
            const dur = duracionDe(i);
            const falta = faltaDe(i);
            const x = encaje(t, n, usarCompleto ? { completo: true } : { espacio: e.espacio }, dur);
            const deshabilitada = ocupado || !!falta || (!x.cabe && !moderador);
            const s = servicioDe(lectura, i.servicioHospitalId);
            const c = colorDe({ color: s?.color ?? 0, opera: s?.opera ?? true });
            return (
              <button
                key={`${i.ref.tipo}:${i.ref.id}`}
                type="button"
                className="mt-item"
                disabled={deshabilitada}
                data-item-cola={i.ref.id}
                onClick={() => alElegir(i, usarCompleto)}
                aria-label={`${i.paciente.iniciales}, ${i.complemento || i.codigo || "cirugía"}, ${textoDuracion(dur)}: ${falta ?? textoEncaje(x)}`}
              >
                <span className="mt-item-t">
                  <span className="mt-l2">
                    {moderador && s ? (
                      <span
                        className="mt-mini-chip"
                        style={
                          {
                            ["--mesa-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})`,
                            ["--mesa-solido" as string]: c.claro,
                          } as CSSProperties
                        }
                      >
                        <IconoServicio icono={s.icono} tamano={12} etiqueta={s.nombre} />
                        {s.abreviatura}
                      </span>
                    ) : null}{" "}
                    {i.paciente.iniciales}
                    {i.paciente.edad !== null ? ` · ${i.paciente.edad} a` : ""}{" "}
                    {i.pediatrico ? (
                      <span className="mt-p" role="img" aria-label="Pediátrico">
                        P
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-l3">
                    {i.codigo ? <span className="mt-cod">{i.codigo}</span> : null}
                    {i.complemento}
                  </span>
                  {falta ? (
                    <span className="mt-falta">{falta}</span>
                  ) : (
                    <span className={x.cabe ? "mt-cabe" : "mt-falta"}>{textoEncaje(x)}</span>
                  )}
                </span>
                <span className="mt-item-du">{textoDuracion(dur)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </Hoja>
  );
}

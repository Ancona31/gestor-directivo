"use client";

import { useState } from "react";
import { Boton } from "@/componentes/ui";
import { fechaLarga, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  opcionesDeExcepcion,
  type OpcionTramo,
} from "@/lib/dominio/quirofano/pantalla-configuracion";
import type { ServicioHospital } from "@/lib/dominio/quirofano/servicios-hospital";
import { NOMBRE_TURNO, ORDEN_TURNOS, type TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import type { ExcepcionSala, SalaConfig } from "@/lib/dominio/quirofano/tramos";
import {
  anularExcepcionAccion,
  guardarExcepcionAccion,
} from "@/lib/servidor/quirofano/configuracion";
import type { DatosAviso } from "./estado";
import { MarcaTramo, nombreTramo } from "./Piezas";

const valorDe = (o: OpcionTramo) => (o.valor === "servicio" ? o.servicioHospitalId : o.valor);

/**
 * Excepciones por fecha de una sala (mantenimiento, un festivo, un turno que se abre o prestar
 * la sala un día): fecha, turno o el día completo, a quién o «Cerrada», y el motivo. Mandan sobre
 * la semana tipo. Van de hoy en adelante; las cirugías ya programadas en ese tramo no se mueven
 * solas (la app avisa cuántas hay).
 */
export function Excepciones({
  sala,
  excepciones,
  servicios,
  hoy,
  ocupado,
  alCambiar,
  avisar,
}: {
  sala: SalaConfig;
  excepciones: readonly ExcepcionSala[];
  servicios: readonly ServicioHospital[];
  hoy: string;
  ocupado: boolean;
  alCambiar: (trabajo: () => Promise<void>) => void;
  avisar: (a: DatosAviso) => void;
}) {
  const porId = new Map(servicios.map((s) => [s.id, s]));
  const opciones = opcionesDeExcepcion(sala, servicios);
  const [fecha, setFecha] = useState(sumarDias(hoy, 1));
  const [turno, setTurno] = useState<TurnoQuirurgico | "">("");
  const [a, setA] = useState("cerrada");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const propias = excepciones
    .filter((e) => e.salaId === sala.id)
    .sort(
      (x, y) =>
        x.fecha.localeCompare(y.fecha) ||
        (x.turno ? ORDEN_TURNOS.indexOf(x.turno) : -1) -
          (y.turno ? ORDEN_TURNOS.indexOf(y.turno) : -1),
    );
  const elegida = opciones.find((o) => valorDe(o) === a) ?? opciones[0];

  function agregar() {
    if (!fecha || fecha < hoy) return setError("Elige una fecha de hoy en adelante.");
    setError(null);
    alCambiar(async () => {
      const r = await guardarExcepcionAccion(sala.id, {
        fecha,
        turno: turno || null,
        asignacion:
          elegida.valor === "servicio"
            ? "servicio"
            : elegida.valor === "colegiada"
              ? "colegiada"
              : "cerrada",
        servicioHospitalId: elegida.valor === "servicio" ? elegida.servicioHospitalId : null,
        motivo: motivo.trim() || null,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setMotivo("");
      avisar({
        titulo: "Excepción agregada",
        mensaje: r.cirugias
          ? `Ya hay ${r.cirugias === 1 ? "1 cirugía programada" : `${r.cirugias} cirugías programadas`} en ese tramo: no se mueven solas.`
          : undefined,
        tono: r.cirugias ? "naranja" : "verde",
      });
    });
  }

  return (
    <div className="cq-grupo">
      {propias.length ? (
        propias.map((e) => {
          const sv = e.servicioHospitalId ? porId.get(e.servicioHospitalId) : null;
          return (
            <div key={e.id} className="cq-fila" data-excepcion={e.fecha}>
              <MarcaTramo asignacion={e.asignacion} servicio={sv} />
              <span className="cq-k">
                <span>
                  {mayuscula(fechaLarga(e.fecha))} ·{" "}
                  {e.turno ? NOMBRE_TURNO[e.turno].toLowerCase() : "todo el día"}
                </span>
                <small>
                  {nombreTramo(e.asignacion, sv)}
                  {e.motivo ? ` · ${e.motivo}` : ""}
                </small>
              </span>
              <Boton
                variante="plano"
                tamano="compacto"
                disabled={ocupado}
                aria-label={`Quitar la excepción del ${fechaLarga(e.fecha)}`}
                onClick={() =>
                  alCambiar(async () => {
                    const r = await anularExcepcionAccion(e.id);
                    if (!r.ok) avisar({ titulo: r.error, tono: "rojo" });
                  })
                }
              >
                Quitar
              </Boton>
            </div>
          );
        })
      ) : (
        <div className="cq-fila">
          <span className="cq-k">
            <small>Sin excepciones. La semana tipo se usa tal cual.</small>
          </span>
        </div>
      )}
      <div className="cq-nueva-ex" role="group" aria-label="Agregar una excepción">
        <input
          type="date"
          className="cq-campo"
          aria-label="Fecha"
          min={hoy}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
        <select
          className="cq-campo"
          aria-label="Turno"
          value={turno}
          onChange={(e) => setTurno(e.target.value as TurnoQuirurgico | "")}
        >
          <option value="">Todo el día</option>
          {ORDEN_TURNOS.map((t) => (
            <option key={t} value={t}>
              {NOMBRE_TURNO[t]}
            </option>
          ))}
        </select>
        <select
          className="cq-campo asignacion"
          aria-label="Se asigna a"
          value={valorDe(elegida)}
          onChange={(e) => setA(e.target.value)}
        >
          {opciones.map((o) => {
            const sv = o.valor === "servicio" ? porId.get(o.servicioHospitalId) : null;
            return (
              <option key={valorDe(o)} value={valorDe(o)}>
                {o.valor === "servicio"
                  ? `${sv?.abreviatura} · ${sv?.nombre}`
                  : nombreTramo(o.valor === "cerrada" ? "cerrada" : "colegiada")}
              </option>
            );
          })}
        </select>
        <input
          type="text"
          className="cq-campo ancho"
          aria-label="Motivo"
          placeholder="Motivo, por ejemplo mantenimiento"
          maxLength={200}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <Boton
          variante="tintado"
          tamano="compacto"
          icono="mas"
          disabled={ocupado}
          onClick={agregar}
        >
          Agregar
        </Boton>
      </div>
      {error ? (
        <p className="cq-error" role="alert" style={{ padding: "0 14px 10px" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

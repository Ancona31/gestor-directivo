"use client";

import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { useMemo, useState } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import {
  horaPropuesta,
  horasPosibles,
  type PendienteColegiada,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import {
  DURACIONES_CORTO,
  servicioDe,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  duracionCorta,
  horaDeMinuto,
  NOMBRE_TURNO,
  ventanaDeTurno,
  type TurnoQuirurgico,
} from "@/lib/dominio/quirofano/tiempo";

export interface LugarPendiente {
  fecha: string;
  salaId: string;
  turno: TurnoQuirurgico;
  /** El minuto donde se soltó (o null: el primer momento libre). */
  inicioMin: number | null;
  /** Clase del tramo para la sesión: su tramo, colegiada o disponible. */
  clase: "propio" | "colegiada" | "disponible";
  /** Tras el cierre, en sala colegiada: se pide al moderador. */
  solicitud: boolean;
}

/**
 * «Programar» una pendiente en el lugar donde se soltó (E4K; maqueta aceptada): el lugar, la hora
 * de inicio (propone el primer momento libre), la duración de un toque y los avisos (poca
 * preparación, pasarse del turno; «No alcanza» si no cabe). Su tramo queda programado; la sala
 * colegiada o el hueco disponible, propuesta. Tras el cierre, en sala colegiada, se pide con
 * motivo («Solicitar»).
 */
export function HojaProgramarPendiente({
  tablero: t,
  pendiente: p,
  lugar,
  alCancelar,
  alConfirmar,
}: {
  tablero: TableroColegiado;
  pendiente: PendienteColegiada | null;
  lugar: LugarPendiente | null;
  alCancelar: () => void;
  /** Devuelve el error en llano o null. */
  alConfirmar: (d: {
    inicioMin: number;
    duracionMin: number;
    motivo: string;
  }) => Promise<string | null>;
}) {
  return (
    <Hoja
      abierto={!!p && !!lugar}
      alCerrar={alCancelar}
      titulo={lugar?.solicitud ? "Solicitar agregarla" : "Programar"}
      tituloLargo
      descripcion={p ? `${p.paciente} · ${p.procedimiento}` : undefined}
      tamano="chico"
      cerrarConGesto={false}
    >
      {p && lugar ? (
        <Cuerpo
          key={`${p.id}|${lugar.fecha}|${lugar.salaId}|${lugar.turno}|${lugar.inicioMin}`}
          t={t}
          p={p}
          lugar={lugar}
          alCancelar={alCancelar}
          alConfirmar={alConfirmar}
        />
      ) : null}
    </Hoja>
  );
}

function Cuerpo({
  t,
  p,
  lugar,
  alCancelar,
  alConfirmar,
}: {
  t: TableroColegiado;
  p: PendienteColegiada;
  lugar: LugarPendiente;
  alCancelar: () => void;
  alConfirmar: (d: {
    inicioMin: number;
    duracionMin: number;
    motivo: string;
  }) => Promise<string | null>;
}) {
  const [duracion, setDuracion] = useState(p.duracionMin);
  const horas = useMemo(
    () => horasPosibles(t, lugar.salaId, lugar.fecha, lugar.turno, duracion),
    [t, lugar, duracion],
  );
  const [elegida, setElegida] = useState<number | null>(() =>
    horaPropuesta(horas, lugar.inicioMin),
  );
  const inicio =
    elegida !== null && horas.some((h) => h.inicio === elegida)
      ? elegida
      : horaPropuesta(horas, elegida ?? lugar.inicioMin);
  const h = horas.find((x) => x.inicio === inicio) ?? null;
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const sala = t.salas.find((s) => s.id === lugar.salaId)?.nombre ?? "";
  const mio = servicioDe(t, t.sesion.servicioHospitalId);
  const horario = t.turnos.find((x) => x.turno === lugar.turno);
  const finTurno = horario ? ventanaDeTurno(horario).fin : null;
  const duraciones = DURACIONES_CORTO.includes(p.duracionMin as (typeof DURACIONES_CORTO)[number])
    ? DURACIONES_CORTO
    : [...DURACIONES_CORTO, p.duracionMin].sort((a, b) => a - b);
  const tramo =
    lugar.clase === "propio"
      ? `tu tramo${mio ? ` de ${mio.nombre}` : ""}`
      : lugar.clase === "colegiada"
        ? "sala colegiada"
        : "hueco disponible";
  const listo = inicio !== null && !ocupado && (!lugar.solicitud || !!motivo.trim());

  return (
    <div className="qx" data-hoja-programar-pendiente="">
      <div className="qp-lugar">
        <b>{mayuscula(fechaLarga(lugar.fecha))}</b>
        <span>
          {sala} · {NOMBRE_TURNO[lugar.turno]} · {tramo}
        </span>
      </div>
      <label className="qp-hf">
        <span className="qp-k">
          Hora de inicio
          {horas.length ? (
            <small>Primer momento libre: {horaDeMinuto(horas[0].inicio)}</small>
          ) : null}
        </span>
        <select
          className="qp-inp"
          aria-label="Hora de inicio"
          value={inicio ?? ""}
          disabled={!horas.length}
          onChange={(e) => setElegida(Number(e.target.value))}
        >
          {horas.map((x) => (
            <option key={x.inicio} value={x.inicio}>
              {horaDeMinuto(x.inicio)}
            </option>
          ))}
        </select>
      </label>
      <div className="qp-hf">
        <span className="qp-k">
          {ETIQUETA_TIEMPO_SALA}
          {inicio !== null ? (
            <small>
              {horaDeMinuto(inicio)} a {horaDeMinuto(inicio + duracion)}
            </small>
          ) : null}
        </span>
        <div className="qp-quick" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
          {duraciones.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === duracion}
              onClick={() => setDuracion(d)}
            >
              {duracionCorta(d)}
            </button>
          ))}
        </div>
      </div>
      {lugar.solicitud ? (
        <label className="qp-hf">
          <span className="qp-k">
            Motivo <small>El moderador la aprueba o la rechaza.</small>
          </span>
          <textarea
            className="qp-texto"
            aria-label="Motivo"
            maxLength={300}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </label>
      ) : null}
      <div className="qp-avs">
        {!horas.length ? (
          <div className="qp-av" data-tono="mal" data-no-alcanza="">
            <Icono nombre="atencion" tamano={16} />
            No alcanza el tiempo quirúrgico para esta cirugía
          </div>
        ) : null}
        {h?.avisos.includes("preparacion") ? (
          <div className="qp-av">
            <Icono nombre="atencion" tamano={16} />
            Quedan menos de {t.preparacionMin} min para preparar la sala
          </div>
        ) : null}
        {h?.avisos.includes("turno") && finTurno !== null ? (
          <div className="qp-av">
            <Icono nombre="atencion" tamano={16} />
            Termina después del fin del turno ({horaDeMinuto(finTurno)})
          </div>
        ) : null}
        <div className="qp-av" data-tono="info">
          <Icono nombre="info" tamano={16} />
          {lugar.solicitud
            ? "La colegiada ya se cerró: se pide al moderador."
            : lugar.clase === "propio"
              ? "Es tu tramo: queda programada sin pasar por la junta."
              : "Sala colegiada: queda propuesta hasta que el moderador cierre la junta."}
        </div>
        {error ? (
          <div className="qp-av" data-tono="mal" role="alert">
            <Icono nombre="atencion" tamano={16} />
            {error}
          </div>
        ) : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Boton variante="gris" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton
          disabled={!listo}
          cargando={ocupado}
          data-confirmar-programar=""
          onClick={async () => {
            if (inicio === null) return;
            setOcupado(true);
            setError(null);
            const e = await alConfirmar({
              inicioMin: inicio,
              duracionMin: duracion,
              motivo: motivo.trim(),
            });
            setOcupado(false);
            setError(e);
          }}
        >
          {lugar.solicitud ? "Solicitar" : "Programar"}
        </Boton>
      </div>
    </div>
  );
}

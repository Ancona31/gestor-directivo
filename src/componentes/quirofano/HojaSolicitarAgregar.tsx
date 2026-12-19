"use client";

import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { useMemo, useState } from "react";
import { Boton, Hoja } from "@/componentes/ui";
import {
  DURACIONES_CORTO,
  huecosDeCelda,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import { fechaCorta, mayuscula } from "@/lib/dominio/quirofano/dia";
import type { LugarSala, PacienteCola } from "@/lib/dominio/quirofano/tablero/tipos";
import {
  duracionCorta,
  horaDeMinuto,
  NOMBRE_TURNO,
  turnoDelMinuto,
  ventanaDeTurno,
} from "@/lib/dominio/quirofano/tiempo";
import { Resultado } from "./Piezas";

export interface PropsHojaSolicitarAgregar {
  abierto: boolean;
  tablero: TableroColegiado;
  /** El paciente de la cola de consulta externa del servicio (nunca de otro servicio). */
  paciente: PacienteCola | null;
  lugar: LugarSala | null;
  alCancelar: () => void;
  /** Devuelve el error en llano o null. */
  alSolicitar: (d: {
    lugar: LugarSala;
    duracionMin: number;
    motivo: string;
  }) => Promise<string | null>;
}

/**
 * «Solicitar agregar» de la cola de consulta externa (quirofano-colegiada.md §5.1; origen §10
 * «Cambios después del cierre»): con la colegiada ya cerrada, el jefe o su suplente de un servicio
 * de Argus piden agregar a un paciente de su cola en un hueco libre de una sala colegiada, con su
 * motivo. Al moderador le llega para aprobar o rechazar con un toque (app.fn_solicitar_cambio,
 * 0988). Solo hora, duración y motivo: el resto ya viene de la cola. Lista de ajustes, poco texto.
 */
export function HojaSolicitarAgregar(props: PropsHojaSolicitarAgregar) {
  const { abierto, lugar, paciente, alCancelar, tablero: t } = props;
  return (
    <Hoja
      abierto={abierto && !!lugar && !!paciente}
      alCerrar={alCancelar}
      titulo="Solicitar agregar"
      descripcion={
        lugar
          ? `${mayuscula(fechaCorta(lugar.fecha))} · ${t.salas.find((s) => s.id === lugar.salaId)?.nombre ?? ""}`
          : undefined
      }
      tamano="chico"
      cerrarConGesto={false}
    >
      {lugar && paciente ? (
        <Formulario
          key={`${paciente.id}${lugar.fecha}${lugar.salaId}${lugar.inicioMin}`}
          {...props}
          lugar={lugar}
          paciente={paciente}
        />
      ) : null}
    </Hoja>
  );
}

function Formulario({
  tablero: t,
  lugar,
  paciente,
  alCancelar,
  alSolicitar,
}: PropsHojaSolicitarAgregar & { lugar: LugarSala; paciente: PacienteCola }) {
  const turno = turnoDelMinuto(lugar.inicioMin, t.turnos);
  const [inicio, setInicio] = useState(lugar.inicioMin);
  const [duracion, setDuracion] = useState<number | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const horas = useMemo(() => {
    const h = turno ? t.turnos.find((x) => x.turno === turno) : null;
    if (!h) return [lugar.inicioMin];
    const v = ventanaDeTurno(h);
    const out: number[] = [];
    for (let m = v.inicio; m < v.fin; m += 15) out.push(m);
    return out;
  }, [t.turnos, turno, lugar.inicioMin]);
  const libres = turno ? huecosDeCelda(t, lugar.salaId, lugar.fecha, turno, 15) : [];
  const listo = !ocupado && !!duracion && motivo.trim().length > 0;

  const solicitar = async () => {
    if (!duracion) return;
    setOcupado(true);
    const e = await alSolicitar({
      lugar: { ...lugar, inicioMin: inicio },
      duracionMin: duracion,
      motivo: motivo.trim(),
    });
    setOcupado(false);
    setError(e);
  };

  return (
    <div className="qx pb-2" data-hoja-solicitar-agregar="">
      <Resultado tono="aviso" titulo="La colegiada ya se cerró">
        El moderador aprueba o rechaza.
      </Resultado>
      <div className="qx-gt">Paciente</div>
      <div className="qx-grp">
        <div className="qx-set">
          <span className="qx-k">
            {paciente.paciente}
            <small>
              Consulta externa
              {paciente.procedimiento ? ` · ${paciente.procedimiento}` : ""}
            </small>
          </span>
        </div>
      </div>
      <div className="qx-gt">Lugar</div>
      <div className="qx-grp">
        <label className="qx-set">
          <span className="qx-k">
            Hora de inicio
            <small>
              {libres.length
                ? `Primer momento libre: ${horaDeMinuto(libres[0].inicio)}`
                : "Ese turno ya no tiene tiempo libre"}
            </small>
          </span>
          <select
            aria-label="Hora de inicio"
            value={inicio}
            onChange={(e) => setInicio(Number(e.target.value))}
          >
            {horas.map((m) => (
              <option key={m} value={m}>
                {horaDeMinuto(m)}
                {turno ? ` · ${NOMBRE_TURNO[turno].toLowerCase()}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="qx-set" data-columna="">
          <span className="qx-k">
            {ETIQUETA_TIEMPO_SALA}
            <span className="qx-obl">obligatoria</span>
            <small>{AYUDA_TIEMPO_SALA}</small>
            {duracion ? (
              <small>
                {horaDeMinuto(inicio)} a {horaDeMinuto(inicio + duracion)}
              </small>
            ) : null}
          </span>
          <div className="qx-quick" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
            {DURACIONES_CORTO.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={duracion === d}
                onClick={() => setDuracion(d)}
              >
                {duracionCorta(d)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="qx-gt">Motivo</div>
      <div className="qx-grp">
        <div className="qx-set">
          <textarea
            aria-label="Motivo"
            className="min-h-14 w-full resize-y bg-transparent text-subencabezado outline-none"
            maxLength={300}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
      </div>
      {error ? (
        <div className="mt-2" role="alert">
          <Resultado tono="mal" titulo={error} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton
          disabled={!listo}
          cargando={ocupado}
          data-solicitar-agregar=""
          onClick={() => void solicitar()}
        >
          Solicitar
        </Boton>
      </div>
    </div>
  );
}

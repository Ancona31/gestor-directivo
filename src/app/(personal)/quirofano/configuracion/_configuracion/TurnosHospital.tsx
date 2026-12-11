"use client";

import { useState } from "react";
import { Boton } from "@/componentes/ui";
import type { ConfiguracionQuirofano } from "@/lib/datos/quirofano/configuracion";
import { NOMBRE_TURNO, type HorarioTurno } from "@/lib/dominio/quirofano/tiempo";
import {
  AVISO_PREPARACION_CERO,
  cruzaMedianoche,
  turnosParaGuardar,
  validarPreparacion,
  validarTurnos,
} from "@/lib/dominio/quirofano/turnos";
import { guardarTurnosAccion } from "@/lib/servidor/quirofano/configuracion";
import type { DatosAviso } from "./estado";

const PREPARACIONES = [0, 5, 10, 15, 20, 30, 45, 60, 75, 90, 120] as const;

/**
 * Turnos del hospital y preparación de sala (maqueta `cfgTurnosH`): un renglón con lo vigente y
 * «Cambiar», que abre los horarios. Sábado y domingo llevan los mismos tres turnos (no hay
 * «jornada acumulada» como turno). La preparación admite 0, con el aviso «No se recomienda
 * dejarlo en 0»; solo avisa, no bloquea.
 */
export function TurnosHospital({
  config,
  alGuardar,
  avisar,
}: {
  config: ConfiguracionQuirofano;
  alGuardar: () => Promise<void>;
  avisar: (a: DatosAviso) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [turnos, setTurnos] = useState<HorarioTurno[]>(config.turnos);
  const [prep, setPrep] = useState(config.preparacionMin);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  function abrir() {
    setTurnos(config.turnos);
    setPrep(config.preparacionMin);
    setError(null);
    setAbierto(true);
  }

  async function guardar() {
    const e = validarTurnos(turnos);
    if (e) return setError(e);
    const p = validarPreparacion(prep);
    if (!p.ok) return setError(p.mensaje);
    const cambios = turnosParaGuardar(turnos, config.turnos);
    const cambiaPrep = prep !== config.preparacionMin;
    if (!Object.keys(cambios).length && !cambiaPrep) return setAbierto(false);
    setGuardando(true);
    const r = await guardarTurnosAccion(cambios, cambiaPrep ? prep : null, config.version);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    await alGuardar();
    setAbierto(false);
    avisar({
      titulo: "Turnos guardados",
      mensaje: prep === 0 ? AVISO_PREPARACION_CERO : undefined,
      tono: prep === 0 ? "naranja" : "verde",
    });
  }

  // El que termina al día siguiente (el nocturno de fábrica) lo dice en su burbuja.
  const hora = (t: HorarioTurno) => `${t.inicio}–${t.fin}`;
  const nota = (t: HorarioTurno) =>
    cruzaMedianoche(t) ? `Termina a las ${t.fin} del día siguiente` : undefined;

  return (
    <section className="cq-turnos" aria-label="Turnos del hospital">
      <b>Turnos del hospital</b>
      {config.turnos.map((t) => (
        <span key={t.turno} className="cq-turno" title={nota(t)}>
          {NOMBRE_TURNO[t.turno]} <b>{hora(t)}</b>
        </span>
      ))}
      <span className="cq-turno">
        Preparación <b>{config.preparacionMin} min</b>
      </span>
      {config.preparacionMin === 0 ? (
        <span className="cq-turno" style={{ color: "var(--color-naranja-texto)" }}>
          {AVISO_PREPARACION_CERO}
        </span>
      ) : null}
      <span className="cq-mas">
        {abierto ? null : (
          <Boton variante="tintado" tamano="compacto" onClick={abrir}>
            Cambiar
          </Boton>
        )}
      </span>
      {abierto ? (
        <div className="cq-turnos-editor">
          {turnos.map((t, i) => (
            <fieldset key={t.turno}>
              <legend>{NOMBRE_TURNO[t.turno]}</legend>
              <span className="cq-horas">
                <input
                  type="time"
                  className="cq-campo"
                  aria-label={`${NOMBRE_TURNO[t.turno]}: empieza`}
                  value={t.inicio}
                  onChange={(e) => {
                    setError(null);
                    setTurnos(
                      turnos.map((x, k) => (k === i ? { ...x, inicio: e.target.value } : x)),
                    );
                  }}
                />
                a
                <input
                  type="time"
                  className="cq-campo"
                  aria-label={`${NOMBRE_TURNO[t.turno]}: termina`}
                  value={t.fin}
                  onChange={(e) => {
                    setError(null);
                    setTurnos(turnos.map((x, k) => (k === i ? { ...x, fin: e.target.value } : x)));
                  }}
                />
              </span>
            </fieldset>
          ))}
          <label>
            Preparación de sala
            <select
              className="cq-campo"
              value={prep}
              onChange={(e) => {
                setError(null);
                setPrep(Number(e.target.value));
              }}
            >
              {[...new Set([...PREPARACIONES, config.preparacionMin])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
            </select>
          </label>
          {prep === 0 ? (
            <div className="cq-aviso" role="status">
              <span>
                <b>{AVISO_PREPARACION_CERO}.</b>
                Sin tiempo de preparación, la app no avisará cuando dos cirugías queden pegadas.
              </span>
            </div>
          ) : null}
          {error ? (
            <p className="cq-error" role="alert" style={{ gridColumn: "1 / -1" }}>
              {error}
            </p>
          ) : null}
          <div className="cq-acciones">
            <Boton variante="gris" tamano="compacto" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
            <Boton tamano="compacto" cargando={guardando} onClick={guardar}>
              Guardar turnos
            </Boton>
          </div>
        </div>
      ) : null}
    </section>
  );
}

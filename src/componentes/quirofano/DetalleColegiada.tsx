"use client";

import { useState } from "react";
import { Boton } from "@/componentes/ui";
import {
  faseDe,
  marcaEstado,
  type CirugiaColegiada,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import { textoSangre } from "@/lib/dominio/quirofano/sangre";
import type { CirugiaTablero } from "@/lib/dominio/quirofano/tablero/tipos";
import { duracionLarga, horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import { Fila, PildoraMaterial, Resultado } from "./Piezas";

const Cie = ({ c }: { c: string }) => (c ? <span className="qx-cie">{c}</span> : null);

/**
 * El detalle de una cirugía del tablero colegiado (todos ven todo de cada cirugía: paciente, NSS,
 * diagnóstico, operación y cirujano; origen §4). Al pie, lo que la sesión puede hacer: «Mover a…»
 * (tocar el lugar en el tablero), «Quitar» y, después del cierre, «Solicitar cambio».
 */
export function DetalleColegiada({
  cirugia: c,
  vista,
  tablero: t,
  movible,
  alMoverA,
  alQuitar,
  alSolicitarCancelar,
  alSolicitarMover,
  alRegresar,
}: {
  cirugia: CirugiaColegiada;
  vista: CirugiaTablero;
  tablero: TableroColegiado;
  movible: boolean;
  alMoverA: () => void;
  alQuitar: () => void;
  /** Devuelve el error en llano o null. */
  alSolicitarCancelar: (motivo: string) => Promise<string | null>;
  alSolicitarMover: (motivo: string) => void;
  /** E4K: el médico de la colegiada regresa una de su servicio a sus pendientes (sin fecha). */
  alRegresar?: () => void;
}) {
  const [solicitar, setSolicitar] = useState<"mover" | "cancelar" | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const marca = marcaEstado(c);
  const sala = t.salas.find((s) => s.id === c.salaId)?.nombre ?? "";
  const mio =
    !t.sesion.moderador &&
    !!t.sesion.servicioHospitalId &&
    c.servicioHospitalId === t.sesion.servicioHospitalId;
  // Después del cierre, en sala colegiada u hueco disponible, el servicio lo pide.
  const puedePedir =
    mio &&
    !c.solicitud &&
    c.fecha > t.hoy &&
    c.tramo !== "propio" &&
    !c.hospitalizado &&
    faseDe(t, c.fecha) === "cerrada";
  const quitable = movible && c.fecha > t.hoy;
  return (
    <div data-detalle-colegiada="">
      <div className="qx-gt" style={{ marginTop: 2 }}>
        <span className="qx-pl" data-tono={marca.tono}>
          {marca.texto}
        </span>
        {c.cambioPosterior ? (
          <span className="qx-pl" data-tono="naranja">
            Cambio posterior
          </span>
        ) : null}
        {c.solicitud ? (
          <span className="qx-pl" data-tono="linea">
            Cambio solicitado
          </span>
        ) : null}
      </div>
      {c.labsAlterados?.length ? (
        <div data-labs-alterados="">
          <Resultado tono="mal" titulo="Laboratorios alterados">
            {c.labsAlterados.join(" · ")}. Se programó de todos modos.
          </Resultado>
        </div>
      ) : null}
      {c.hospitalizado ? (
        <Resultado
          tono="gris"
          titulo={`Hospitalizado · cama ${c.hospitalizado.cama ?? "—"}`}
          icono="columnas"
        >
          {c.hospitalizado.dias} {c.hospitalizado.dias === 1 ? "día" : "días"} de estancia. Se
          programó directo: no pasa por la junta.
        </Resultado>
      ) : null}
      <div className="qx-grp" style={{ marginTop: 8 }}>
        <Fila k="Servicio">{vista.colegiada?.servicio ?? ""}</Fila>
        <Fila k="NSS y agregado">
          <span className="tabular-nums">
            {c.nss} · {c.agregado}
          </span>
        </Fila>
        {c.edad !== null ? <Fila k="Edad">{c.edad} años</Fila> : null}
        <Fila k="Diagnóstico">
          {c.diagnostico} <Cie c={c.diagnosticoCie10} />
        </Fila>
        <Fila k="Operación">
          {c.procedimiento} <Cie c={c.procedimientoCie9} />
        </Fila>
        <Fila k="Cirujano">{c.cirujano || "—"}</Fila>
      </div>
      <div className="qx-grp" style={{ marginTop: 8 }}>
        <Fila k="Sala">{sala}</Fila>
        <Fila k="Hora">
          {horaDeMinuto(c.inicioMin)} a {horaDeMinuto(c.inicioMin + c.duracionMin)} ·{" "}
          {duracionLarga(c.duracionMin)}
        </Fila>
        <Fila k="Material">
          {c.material ? (
            <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
              <b className="text-texto">{c.material.nombre}</b>
              <PildoraMaterial material={c.material} />
            </span>
          ) : (
            "No"
          )}
        </Fila>
        <Fila k="Sangre">{c.sangre ? textoSangre(c.sangre).replace(/^Sangre: /, "") : "No"}</Fila>
        {c.compromisos ? (
          <Fila k="Compromisos">
            {c.compromisos} {c.compromisos === 1 ? "pendiente" : "pendientes"}
          </Fila>
        ) : null}
      </div>

      {solicitar ? (
        <div className="mt-3" data-solicitar-cambio="">
          <div className="qx-grp">
            <div className="qx-set" data-columna="">
              <span className="qx-k">
                Motivo
                <small>
                  {solicitar === "mover"
                    ? "Después tocas en el tablero adónde pides moverla."
                    : "El moderador la aprueba o la rechaza."}
                </small>
              </span>
              <textarea
                aria-label="Motivo del cambio"
                className="min-h-14 w-full resize-y bg-transparent text-subencabezado outline-none"
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          </div>
          {error ? (
            <p className="mx-2 mt-2 text-pie text-rojo-texto" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mt-3 flex justify-end gap-2 px-2">
            <Boton variante="gris" tamano="compacto" onClick={() => setSolicitar(null)}>
              Cancelar
            </Boton>
            <Boton
              tamano="compacto"
              disabled={!motivo.trim()}
              cargando={ocupado}
              onClick={async () => {
                if (solicitar === "mover") {
                  alSolicitarMover(motivo.trim());
                  return;
                }
                setOcupado(true);
                setError(await alSolicitarCancelar(motivo.trim()));
                setOcupado(false);
              }}
            >
              {solicitar === "mover" ? "Elegir el lugar" : "Solicitar"}
            </Boton>
          </div>
        </div>
      ) : movible || puedePedir ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2 px-2">
          {puedePedir ? (
            <>
              <Boton
                variante="gris"
                tamano="compacto"
                onClick={() => setSolicitar("cancelar")}
                data-solicitar="cancelar"
              >
                Solicitar cancelar
              </Boton>
              <Boton tamano="compacto" onClick={() => setSolicitar("mover")} data-solicitar="mover">
                Solicitar mover
              </Boton>
            </>
          ) : null}
          {quitable && alRegresar ? (
            <Boton
              variante="gris"
              tamano="compacto"
              onClick={alRegresar}
              data-regresar-pendientes=""
            >
              Regresar a mis pendientes
            </Boton>
          ) : null}
          {quitable ? (
            <Boton
              variante="peligro-tintado"
              tamano="compacto"
              onClick={alQuitar}
              data-quitar-colegiada=""
            >
              Quitar
            </Boton>
          ) : null}
          {movible ? (
            <Boton tamano="compacto" onClick={alMoverA} data-mover-a="">
              Mover a…
            </Boton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

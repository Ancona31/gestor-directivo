"use client";

import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { esperaDiasHabiles } from "@/lib/dominio/quirofano/colas";
import { fechaCorta, fechaDiaMes, fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { pildoraIncapacidad } from "@/lib/dominio/quirofano/incapacidad";
import { textoSangre } from "@/lib/dominio/quirofano/sangre";
import type { LugarPropuesto } from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  ContextoTablero,
  MaterialVista,
  PacienteCola,
  SalaTablero,
} from "@/lib/dominio/quirofano/tablero/tipos";
import {
  duracionLarga,
  horaDeMinuto,
  NOMBRE_TURNO,
  turnoDelMinuto,
} from "@/lib/dominio/quirofano/tiempo";
import { NOMBRE_PUNTO, vigenciasProtocolo } from "@/lib/dominio/quirofano/vigencias";
import { CodigoYTexto } from "./CodigoYTexto";
import { Fila, PildoraIncapacidad, PildoraMaterial, Resultado } from "./Piezas";

function LineaMaterial({ m, requiere }: { m?: MaterialVista | null; requiere?: boolean }) {
  if (!m)
    return requiere ? (
      <span className="font-semibold text-rojo-texto">Falta pedirlo</span>
    ) : (
      <>No requiere</>
    );
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
        <b className="text-texto">{m.nombre}</b>
        <PildoraMaterial material={m} />
      </span>
      {m.detalle ? <small className="text-leyenda text-texto-secundario">{m.detalle}</small> : null}
    </span>
  );
}

export interface PropsDetallePaciente {
  paciente: PacienteCola;
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  /** Primeros lugares libres (solo si se puede programar). */
  lugares: readonly LugarPropuesto[];
  alElegirLugar: (l: LugarPropuesto) => void;
  /** Botones al pie (p. ej. «Retirar de la cola» de la jefatura, QX). */
  acciones?: ReactNode;
}

export function tituloPaciente(p: PacienteCola) {
  return {
    titulo: p.paciente,
    subtitulo: `${p.edad} años · ${p.origen === "piso" ? "piso" : "consulta externa"}`,
  };
}

/** Detalle de un paciente de la cola: todo lo que no cabe en el renglón. */
export function DetallePaciente({
  paciente: p,
  contexto: ctx,
  salas,
  lugares,
  alElegirLugar,
  acciones,
}: PropsDetallePaciente) {
  const inc = pildoraIncapacidad(p.incapacidad, ctx.hoy, ctx.prolongadaDias);
  const espera =
    p.origen === "externa"
      ? esperaDiasHabiles(
          { id: p.id, prioritaria: !!p.prioritaria, enviadaEl: p.enviadaEl ?? ctx.hoy },
          { hoy: ctx.hoy, festivos: new Set(Object.keys(ctx.festivos)) },
        )
      : 0;
  return (
    <div>
      {(p.avisos ?? []).map((a) => (
        <Resultado key={a} tono="aviso" titulo="Aviso">
          {a}
        </Resultado>
      ))}
      {p.sinProtocolo ? (
        <Resultado tono="mal" titulo="Sin protocolo completo">
          Falta {p.sinProtocolo.falta.join(", ").toLowerCase()}. {p.sinProtocolo.motivo} ·{" "}
          {p.sinProtocolo.quien}, {p.sinProtocolo.cuando}.
        </Resultado>
      ) : null}
      {p.detenido ? (
        <Resultado tono="mal" titulo={p.detenido.titulo} icono="candado">
          {p.detenido.detalle}
        </Resultado>
      ) : null}
      {p.suspension ? (
        <Resultado
          tono={p.suspension.reprogramable ? "aviso" : "mal"}
          titulo={`Suspendida el ${fechaLarga(p.suspension.fecha)}`}
          icono="pausa"
        >
          {p.suspension.lugar ? `${p.suspension.lugar}: ` : ""}
          {p.suspension.causa}.{p.suspension.falta ? ` Falta: ${p.suspension.falta}.` : ""}
        </Resultado>
      ) : null}
      <div className="qx-grp" style={{ marginTop: 8 }}>
        <Fila k="NSS y agregado">
          <span className="tabular-nums">
            {p.nss} · {p.agregado}
          </span>
        </Fila>
        {p.origen === "piso" ? (
          <>
            <Fila k="Cama">
              {p.cama} · {p.diasEstancia} día{p.diasEstancia === 1 ? "" : "s"} de estancia
            </Fila>
            {p.relojCaderaHoras ? (
              <Fila k="Reloj de cadera">{p.relojCaderaHoras} h desde el ingreso</Fila>
            ) : null}
          </>
        ) : (
          <>
            <Fila k="Espera">
              {espera} de {ctx.esperaDiasHabiles} días hábiles
            </Fila>
            <Fila k="Incapacidad">
              {inc ? (
                <>
                  <PildoraIncapacidad
                    incapacidad={p.incapacidad}
                    hoy={ctx.hoy}
                    umbral={ctx.prolongadaDias}
                  />
                  {inc.descripcion}
                </>
              ) : (
                "No"
              )}
            </Fila>
            <Fila k="Prioridad">{p.prioritaria ? "Prioritario" : "Puede esperar"}</Fila>
            <Fila k="Ruta">{p.ruta === "con_ingreso" ? "Con ingreso" : "Ambulatoria"}</Fila>
            {p.mandadaPor ? (
              <Fila k="La mandó">
                {p.mandadaPor}
                {p.enviadaEl ? ` · ${fechaDiaMes(p.enviadaEl)}` : ""}
              </Fila>
            ) : null}
          </>
        )}
        <Fila k="Diagnóstico">
          <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} />
        </Fila>
        <Fila k="Operación planeada">
          <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
        </Fila>
        <Fila k={p.origen === "piso" ? "Tratante" : "Cirujano"}>{p.cirujano}</Fila>
        <Fila k="Material">
          <LineaMaterial m={p.material} requiere={p.requiereMaterial} />
        </Fila>
        <Fila k="Sangre">{p.sangre ? textoSangre(p.sangre).replace(/^Sangre: /, "") : "No"}</Fila>
      </div>
      {p.protocolo ? (
        <>
          <div className="qx-gt">
            Protocolo{p.archivos ? ` · ${p.archivos} archivo${p.archivos === 1 ? "" : "s"}` : ""}
          </div>
          <div className="qx-grp">
            {vigenciasProtocolo(p.protocolo, ctx.hoy, ctx.vigencias).map((v) => (
              <Fila key={v.punto} k={NOMBRE_PUNTO[v.punto]}>
                {fechaDiaMes(v.fecha)} ·{" "}
                <span
                  className={
                    v.estado === "vencida"
                      ? "text-rojo-texto"
                      : v.estado === "por_vencer"
                        ? "text-naranja-texto"
                        : undefined
                  }
                >
                  {v.estado === "vencida" ? "venció" : "vale hasta"} el {fechaDiaMes(v.vence)}
                </span>
              </Fila>
            ))}
          </div>
        </>
      ) : null}
      {lugares.length ? (
        <>
          <div className="qx-gt">Primeros lugares libres · la duración la eliges al programar</div>
          <div className="qx-hzl">
            {lugares.map((l) => (
              <button
                key={`${l.fecha}${l.salaId}${l.inicioMin}`}
                type="button"
                data-lugar={`${l.fecha}|${l.salaId}|${l.inicioMin}`}
                onClick={() => alElegirLugar(l)}
              >
                <span>
                  {mayuscula(fechaCorta(l.fecha))} · {salas.find((s) => s.id === l.salaId)?.nombre}{" "}
                  · {horaDeMinuto(l.inicioMin)}
                  <small>
                    {NOMBRE_TURNO[l.turno]} · libre hasta {horaDeMinuto(l.finMin)}
                  </small>
                </span>
                <Icono nombre="chevron-derecha" tamano={15} />
              </button>
            ))}
          </div>
        </>
      ) : null}
      {acciones}
    </div>
  );
}

export interface PropsDetalleCirugia {
  cirugia: CirugiaTablero;
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  /** «Lunes 14 de diciembre, turno matutino, primera hora». */
  nombre: string;
  movible: boolean;
  /** Botones de quien programa (desprogramar, confirmar el material), al pie. */
  acciones?: ReactNode;
  /**
   * Cerrada de un internado sin «¿Cómo sale?» (`faltaComoSale`): el aviso lleva a decirlo (el cierre
   * de esa cirugía). Sin él, no se ve.
   */
  alFaltaComoSale?: () => void;
}

const ESTADO: Record<CirugiaTablero["estado"], string> = {
  programada: "Programada",
  propuesta: "Propuesta a la colegiada",
  autorizada: "Autorizada",
  realizada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

/** Píldora del estado (QC1): el verde es de la operada; suspendida y cancelada en rojo. */
const TONO_ESTADO: Record<CirugiaTablero["estado"], string> = {
  programada: "gris",
  propuesta: "linea",
  autorizada: "gris",
  realizada: "verde",
  suspendida: "rojo",
  cancelada: "rojo",
};

export function tituloCirugia(c: CirugiaTablero, salas: readonly SalaTablero[]) {
  const sala = c.salaId ? salas.find((s) => s.id === c.salaId)?.nombre : c.salaColegiada;
  return {
    titulo: c.paciente,
    subtitulo: `${mayuscula(fechaCorta(c.fecha))} · ${sala ?? ""} · ${horaDeMinuto(c.inicioMin)}–${horaDeMinuto(c.inicioMin + c.duracionMin)}`,
  };
}

/** Detalle de una cirugía programada. */
export function DetalleCirugia({
  cirugia: c,
  contexto: ctx,
  salas,
  nombre,
  movible,
  acciones,
  alFaltaComoSale,
}: PropsDetalleCirugia) {
  const turno = turnoDelMinuto(c.inicioMin, ctx.turnos);
  const sala = c.salaId ? salas.find((s) => s.id === c.salaId)?.nombre : null;
  return (
    <div>
      <div className="qx-gt" style={{ marginTop: 2 }}>
        <span className="qx-pl" data-tono={TONO_ESTADO[c.estado]} data-estado-detalle={c.estado}>
          {ESTADO[c.estado]}
        </span>{" "}
        <span data-nombre-cirugia="">{mayuscula(nombre)}</span>
      </div>
      {c.faltaComoSale && alFaltaComoSale ? (
        <button
          type="button"
          className="qx-res qx-res-ir"
          data-tono="aviso"
          data-falta-como-sale=""
          onClick={alFaltaComoSale}
        >
          <Icono nombre="atencion" />
          <b>Falta decir cómo sale</b>
          <Icono nombre="chevron-derecha" />
        </button>
      ) : null}
      {c.salaId === null ? (
        <Resultado
          tono="gris"
          titulo={`En sala colegiada · ${c.salaColegiada ?? ""}`}
          icono="columnas"
        >
          Se mueve o se retira desde el modo colegiado; desde aquí no se programa en salas
          colegiadas.
        </Resultado>
      ) : null}
      {c.material?.estado === "sin_existencia" && c.fecha >= ctx.hoy ? (
        <Resultado tono="mal" titulo="Sin existencia de material">
          Ya contestaron los proveedores y ninguna opción tiene existencia. La cirugía sigue
          programada; decide qué hacer.
        </Resultado>
      ) : null}
      {c.labsAlterados?.length ? (
        <div data-labs-alterados="">
          <Resultado tono="mal" titulo="Laboratorios alterados">
            {c.labsAlterados.join(" · ")}. Se programó de todos modos.
          </Resultado>
        </div>
      ) : null}
      {c.cambioEnColegiada ? (
        <Resultado
          tono="aviso"
          titulo={
            c.cambioEnColegiada.posterior
              ? "Cambió en la colegiada · cambio posterior"
              : "Cambió en la colegiada"
          }
          icono="lapiz"
        >
          De {c.cambioEnColegiada.de} a {c.cambioEnColegiada.a} · lo movió{" "}
          {c.cambioEnColegiada.quien}, {c.cambioEnColegiada.cuando}.
        </Resultado>
      ) : null}
      {c.compromisos?.length ? (
        <>
          <div className="qx-gt">Compromisos de la colegiada</div>
          <div className="qx-grp" data-compromisos-cirugia="">
            {c.compromisos.map((k) => (
              <Fila key={`${k.responsable}${k.texto}${k.paraFecha}`} k={k.responsable || "—"}>
                {k.texto} · {fechaDiaMes(k.paraFecha)}
              </Fila>
            ))}
          </div>
        </>
      ) : null}
      <div className="qx-grp" style={{ marginTop: 8 }}>
        <Fila k="Origen">
          {c.origen === "piso"
            ? `Piso · cama ${c.cama ?? ""}${c.diasEstancia ? ` · ${c.diasEstancia} días` : ""}`
            : `Consulta externa${c.mandadaPor ? ` · ${c.mandadaPor}` : ""}`}
        </Fila>
        {c.incapacidad ? (
          <Fila k="Incapacidad">
            <PildoraIncapacidad
              incapacidad={c.incapacidad}
              hoy={ctx.hoy}
              umbral={ctx.prolongadaDias}
            />
            {pildoraIncapacidad(c.incapacidad, ctx.hoy, ctx.prolongadaDias)?.descripcion}
          </Fila>
        ) : null}
        <Fila k="NSS y agregado">
          <span className="tabular-nums">
            {c.nss} · {c.agregado}
          </span>
        </Fila>
        <Fila k="Diagnóstico">
          <CodigoYTexto codigo={c.diagnosticoCie10} texto={c.diagnostico} />
        </Fila>
        <Fila k="Operación">
          <CodigoYTexto codigo={c.procedimientoCie9} texto={c.procedimiento} />
        </Fila>
        <Fila k="Cirujano">{c.cirujano}</Fila>
      </div>
      <div className="qx-grp" style={{ marginTop: 8 }}>
        <Fila k="Sala">
          {sala
            ? `${sala} · ${turno ? `turno ${turno}` : "fuera de turno"}`
            : `${c.salaColegiada} · colegiada`}
        </Fila>
        <Fila k="Hora">
          {horaDeMinuto(c.inicioMin)} a {horaDeMinuto(c.inicioMin + c.duracionMin)} ·{" "}
          {duracionLarga(c.duracionMin)}
        </Fila>
        <Fila k="Material">
          <LineaMaterial m={c.material} />
        </Fila>
        <Fila k="Sangre">{c.sangre ? textoSangre(c.sangre).replace(/^Sangre: /, "") : "No"}</Fila>
      </div>
      {ctx.puedeProgramar && c.salaId !== null ? (
        <p className="mt-2.5 px-2 text-pie text-texto-secundario">
          {movible
            ? "Para moverla, arrástrala a otro turno o día: queda con su misma duración."
            : "Fecha pasada o de hoy: ya no se mueve ni se desprograma."}
        </p>
      ) : null}
      {acciones}
    </div>
  );
}

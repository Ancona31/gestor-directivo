"use client";

import type { CSSProperties } from "react";
import { Icono } from "@/componentes/ui";
import { duracionCorta, horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import {
  ETIQUETA_RESULTADO,
  ICONO_RESULTADO,
  resultadoDe,
  tonoEvento,
} from "@/lib/dominio/quirofano/tablero/estado-evento";
import type { CirugiaTablero, PacienteCola } from "@/lib/dominio/quirofano/tablero/tipos";
import { CodigoYTexto } from "./CodigoYTexto";
import { IconoConBurbuja, IconoMaterial, PildoraIncapacidad, SangreCorta } from "./Piezas";

/** Altura según la duración: corta (≤ 1 h 30), media (≤ 2 h 30) o larga. */
export const tamanoDe = (min: number) => (min <= 90 ? "s" : min <= 150 ? "m" : "l");

/**
 * Iconos de una cirugía: laboratorios alterados (rojo), cama (piso), compromiso de la colegiada,
 * cambió en la colegiada o tras publicar, material y sangre.
 */
export function IconosCirugia({
  c,
}: {
  c: Pick<
    CirugiaTablero,
    | "origen"
    | "cama"
    | "cambioEnColegiada"
    | "cambioTrasPublicar"
    | "material"
    | "sangre"
    | "labsAlterados"
    | "compromisos"
  >;
}) {
  return (
    <>
      {c.labsAlterados?.length ? (
        <IconoConBurbuja
          titulo="Laboratorios alterados"
          texto={c.labsAlterados.join(" · ")}
          tono="rojo"
        >
          <Icono nombre="atencion" />
        </IconoConBurbuja>
      ) : null}
      {c.origen === "piso" ? (
        <IconoConBurbuja titulo="Hospitalizado" texto={`Cama ${c.cama ?? ""}`.trim()}>
          <Icono nombre="cama" />
        </IconoConBurbuja>
      ) : null}
      {c.compromisos?.length ? (
        <IconoConBurbuja
          titulo={c.compromisos.length === 1 ? "Compromiso" : `${c.compromisos.length} compromisos`}
          texto={c.compromisos.map((k) => `${k.responsable}: ${k.texto}`).join(" · ")}
          tono="amarillo"
        >
          <Icono nombre="bandera" />
        </IconoConBurbuja>
      ) : null}
      {c.cambioEnColegiada ? (
        <IconoConBurbuja
          titulo="Cambió en la colegiada"
          texto={`De ${c.cambioEnColegiada.de} a ${c.cambioEnColegiada.a}`}
          tono="naranja"
        >
          <Icono nombre="lapiz" />
        </IconoConBurbuja>
      ) : null}
      {c.cambioTrasPublicar ? (
        <IconoConBurbuja
          titulo="Cambió después de publicar"
          texto={c.cambioTrasPublicar.texto}
          tono="naranja"
        >
          <Icono nombre="lapiz" />
        </IconoConBurbuja>
      ) : null}
      {c.material ? <IconoMaterial material={c.material} /> : null}
      {c.sangre ? <SangreCorta sangre={c.sangre} /> : null}
    </>
  );
}

/**
 * El resultado de la cirugía con palabra (QC1: el estado no depende solo del color): operada,
 * suspendida o cancelada, con su icono y su burbuja. Sin resultado, nada.
 */
export function MarcaResultado({ c }: { c: Pick<CirugiaTablero, "estado"> }) {
  const r = resultadoDe(c);
  if (!r) return null;
  return (
    <span className="qx-res-ev" data-resultado={r}>
      <IconoConBurbuja titulo={ETIQUETA_RESULTADO[r]} tono={r === "operada" ? "verde" : "rojo"}>
        <Icono nombre={ICONO_RESULTADO[r]} />
      </IconoConBurbuja>
    </span>
  );
}

/** Estilo de una tarjeta: el tono de su estado y, en el colegiado, el color de su servicio (chip). */
function estiloTarjeta(col: CirugiaTablero["colegiada"]): CSSProperties | undefined {
  return col
    ? ({ ["--qc-serv" as string]: `light-dark(${col.claro}, ${col.oscuro})` } as CSSProperties)
    : undefined;
}

/** Marcas que solo lleva el tablero colegiado: compromiso, cambio posterior, cambio solicitado. */
function MarcasColegiada({ c }: { c: CirugiaTablero }) {
  const col = c.colegiada;
  if (!col) return null;
  return (
    <>
      {col.compromisos ? (
        <IconoConBurbuja
          titulo={
            col.compromisos === 1
              ? "Compromiso pendiente"
              : `${col.compromisos} compromisos pendientes`
          }
          tono="amarillo"
        >
          <Icono nombre="bandera" />
        </IconoConBurbuja>
      ) : null}
      {col.cambioPosterior ? (
        <IconoConBurbuja titulo="Cambio posterior al cierre" tono="naranja">
          <Icono nombre="lapiz" />
        </IconoConBurbuja>
      ) : null}
      {col.solicitud ? (
        <IconoConBurbuja titulo="Cambio solicitado" texto="Espera la respuesta del moderador">
          <Icono nombre="bandeja" />
        </IconoConBurbuja>
      ) : null}
    </>
  );
}

export interface PropsTarjetaCirugia {
  cirugia: CirugiaTablero;
  /** Con la hora de fin a la vista (vista Día: «08:00–10:30»). */
  conFin?: boolean;
  /** Hoy de la unidad y el umbral de «prolongada»: la píldora RT/EG (consulta externa). */
  hoy?: string;
  prolongadaDias?: number;
  /** Se puede arrastrar (jefe, fecha futura, sala propia). */
  movible: boolean;
  /** Recién movida o programada: aparece con un pulso. */
  nueva?: boolean;
  alTocar: (c: CirugiaTablero, ancla: HTMLElement) => void;
}

/**
 * Tarjeta compacta (Ángel, 10-dic): hora, nombre, diagnóstico y cirugía; barra de color, iconos con
 * burbuja y altura según la duración. Todo lo demás, al tocar. Nada se recorta ni lleva «…» (QY,
 * «cero colisiones»): el texto parte renglón y la columna tiene un ancho mínimo en el que caben sus
 * palabras.
 *
 * Color (QC1, `tonoEvento`): el del ESTADO. Programada de piso azul y de consulta externa turquesa
 * («Mi servicio»); en el colegiado programada pizarra y propuesta morada, con el servicio en su chip
 * (abreviatura sobre su color). Operada verde, suspendida roja, cancelada roja y tachada.
 */
export function TarjetaCirugia({
  cirugia: c,
  movible,
  nueva,
  alTocar,
  hoy,
  prolongadaDias,
  conFin = false,
}: PropsTarjetaCirugia) {
  const hora = horaDeMinuto(c.inicioMin);
  const fin = horaDeMinuto(c.inicioMin + c.duracionMin);
  // Tablero colegiado (E4B): el color del servicio (claro y oscuro) va en el chip de su
  // abreviatura, que identifica; el evento lleva el color de su estado (QC1).
  const col = c.colegiada ?? null;
  const tono = tonoEvento(c, col ? "colegiado" : "servicio");
  const resultado = resultadoDe(c);
  const estadoTxt = resultado
    ? `. ${ETIQUETA_RESULTADO[resultado]}`
    : col && c.estado === "propuesta"
      ? ". Propuesta"
      : col && c.estado === "autorizada"
        ? ". Autorizada"
        : "";
  return (
    <button
      type="button"
      className="qx-cx"
      style={estiloTarjeta(col)}
      data-tono-evento={tono}
      data-servicio={col ? col.abreviatura : undefined}
      data-atenuada={col?.atenuada ? "" : undefined}
      data-gris={col?.gris ? "" : undefined}
      data-origen={c.origen}
      data-tam={tamanoDe(c.duracionMin)}
      data-estado={c.estado}
      data-nuevo={nueva ? "" : undefined}
      data-cambio-publicado={c.cambioTrasPublicar ? "" : undefined}
      data-cirugia={c.id}
      data-arrastre={movible ? `cirugia:${c.id}` : undefined}
      data-burbuja-fila=""
      aria-label={`${hora} a ${fin}: ${col ? `${col.servicio}, ` : ""}${c.paciente}. ${c.diagnostico}. ${c.procedimiento}${estadoTxt}. Ver detalle`}
      onClick={(e) => alTocar(c, e.currentTarget)}
    >
      <span className="qx-cx-h">
        <span className="qx-cx-t">{conFin ? `${hora}–${fin}` : hora}</span>
        {col ? (
          <span className="qc-ab" data-chip-servicio={col.abreviatura}>
            {col.abreviatura}
          </span>
        ) : null}
        <span className="qx-mis">
          <MarcaResultado c={c} />
          {c.incapacidad && hoy ? (
            <PildoraIncapacidad incapacidad={c.incapacidad} hoy={hoy} umbral={prolongadaDias} />
          ) : null}
          <IconosCirugia c={c} />
          {col ? <MarcasColegiada c={c} /> : null}
        </span>
      </span>
      <span className="qx-cx-n">{c.paciente}</span>
      <span className="qx-cx-d">
        <CodigoYTexto codigo={c.diagnosticoCie10} texto={c.diagnostico} />
      </span>
      <span className="qx-cx-o">
        <CodigoYTexto codigo={c.procedimientoCie9} texto={c.procedimiento} />
      </span>
    </button>
  );
}

/** La copia que se lleva en la mano al arrastrar (cirugía o paciente de la cola). */
export function ContenidoCopia({
  cirugia,
  paciente,
}: {
  cirugia?: CirugiaTablero | null;
  paciente?: PacienteCola | null;
}) {
  const x = cirugia ?? paciente;
  if (!x) return null;
  const cabeza = cirugia
    ? `${horaDeMinuto(cirugia.inicioMin)} · ${duracionCorta(cirugia.duracionMin)}`
    : paciente?.origen === "piso"
      ? `Piso · cama ${paciente.cama ?? ""}`
      : "Consulta externa";
  const col = cirugia?.colegiada ?? null;
  return (
    <div
      className="qx-cx"
      data-origen={x.origen}
      data-tono-evento={cirugia ? tonoEvento(cirugia, col ? "colegiado" : "servicio") : undefined}
      data-tam={cirugia ? tamanoDe(cirugia.duracionMin) : "s"}
      style={estiloTarjeta(col)}
    >
      <span className="qx-cx-h">
        <span className="qx-cx-t">{cabeza}</span>
        {col ? <span className="qc-ab">{col.abreviatura}</span> : null}
      </span>
      <span className="qx-cx-n">{x.paciente}</span>
      <span className="qx-cx-d">
        <CodigoYTexto codigo={x.diagnosticoCie10} texto={x.diagnostico} />
      </span>
      <span className="qx-cx-o">
        <CodigoYTexto codigo={x.procedimientoCie9} texto={x.procedimiento} />
      </span>
      <span className="qx-copia-s" data-copia-estado="">
        Suelta en un turno con espacio
      </span>
    </div>
  );
}

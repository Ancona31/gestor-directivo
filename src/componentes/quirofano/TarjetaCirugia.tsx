"use client";

import type { CSSProperties } from "react";
import { Icono } from "@/componentes/ui";
import { duracionCorta, horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import type { CirugiaTablero, PacienteCola } from "@/lib/dominio/quirofano/tablero/tipos";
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
 * Tarjeta compacta (Ángel, 10-dic): hora, nombre, diagnóstico y cirugía; barra de color (piso azul,
 * externa turquesa), iconos con burbuja y altura según la duración. Todo lo demás, al tocar. Nada se
 * recorta ni lleva «…» (QY, «cero colisiones»): el texto parte renglón y la columna tiene un ancho
 * mínimo en el que caben sus palabras.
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
  // Tablero colegiado (E4B): el color del servicio (claro y oscuro) y su abreviatura, que identifica.
  const col = c.colegiada ?? null;
  return (
    <button
      type="button"
      className="qx-cx"
      style={
        col
          ? ({ ["--oc" as string]: `light-dark(${col.claro}, ${col.oscuro})` } as CSSProperties)
          : undefined
      }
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
      aria-label={`${hora} a ${fin}: ${col ? `${col.servicio}, ` : ""}${c.paciente}. ${c.diagnostico}. ${c.procedimiento}${col && c.estado === "propuesta" ? ". Propuesta" : ""}${col && c.estado === "autorizada" ? ". Autorizada" : ""}. Ver detalle`}
      onClick={(e) => alTocar(c, e.currentTarget)}
    >
      <span className="qx-cx-h">
        <span className="qx-cx-t">{conFin ? `${hora}–${fin}` : hora}</span>
        {col ? <span className="qc-ab">{col.abreviatura}</span> : null}
        <span className="qx-mis">
          {c.incapacidad && hoy ? (
            <PildoraIncapacidad incapacidad={c.incapacidad} hoy={hoy} umbral={prolongadaDias} />
          ) : null}
          <IconosCirugia c={c} />
          {col ? <MarcasColegiada c={c} /> : null}
        </span>
      </span>
      <span className="qx-cx-n">{c.paciente}</span>
      <span className="qx-cx-d">{c.diagnostico}</span>
      <span className="qx-cx-o">{c.procedimiento}</span>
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
      data-tam={cirugia ? tamanoDe(cirugia.duracionMin) : "s"}
      style={
        col
          ? ({ ["--oc" as string]: `light-dark(${col.claro}, ${col.oscuro})` } as CSSProperties)
          : undefined
      }
    >
      <span className="qx-cx-h">
        <span className="qx-cx-t">{cabeza}</span>
        {col ? <span className="qc-ab">{col.abreviatura}</span> : null}
      </span>
      <span className="qx-cx-n">{x.paciente}</span>
      <span className="qx-cx-d">{x.diagnostico}</span>
      <span className="qx-cx-o">{x.procedimiento}</span>
      <span className="qx-copia-s" data-copia-estado="">
        Suelta en un turno con espacio
      </span>
    </div>
  );
}

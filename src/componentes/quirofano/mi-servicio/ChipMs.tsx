"use client";

import { Icono } from "@/componentes/ui";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { nombreCorto } from "@/lib/dominio/quirofano/mi-servicio/chip";
import type { CirugiaMs, TurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { etiquetaAlergias } from "@/lib/dominio/quirofano/alergias";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { PalabrasEnteras } from "../PalabrasEnteras";
import { Tocable } from "../Tocable";
import { estiloServicio } from "../mesa/Espacio";
import { useMiServicio } from "./contexto";
import { marcaMaterial } from "./marcaMaterial";
import { cambioTrasPublicar, duracionCorta } from "./util";

const ESTADO: Record<CirugiaMs["estadoChip"], string> = {
  programada: "programada",
  operada: "operada",
  suspendida: "suspendida",
  cancelada: "cancelada",
};

type IconoMarcaMs = "atencion" | "material" | "reloj" | "completo" | "lapiz";

/** Las marcas de la esquina (máximo dos en Semana) con su texto para la burbuja. */
export function marcasChip(
  c: CirugiaMs,
  cambio: string | null = null,
  /** El turno cuenta como completo (marcado, o esta cirugía lo llena). */
  completo = c.turnoCompleto,
  /** Cerrada, pero falta anotar el material que se usó. */
  faltaUsado = false,
): { k: string; icono: IconoMarcaMs; texto: string }[] {
  const out: { k: string; icono: IconoMarcaMs; texto: string }[] = [];
  // El material primero: en Semana solo caben dos y es lo que decide si se opera.
  const material = marcaMaterial(c, faltaUsado);
  if (material) out.push({ k: "m", icono: "material", texto: material.texto });
  if (cambio) out.push({ k: "c", icono: "lapiz", texto: cambio });
  if (c.protocoloIncompleto.length)
    out.push({
      k: "p",
      icono: "atencion",
      texto: `Protocolo incompleto: ${textoDeFalta(c.protocoloIncompleto, "sigue")}`,
    });
  if (completo) out.push({ k: "t", icono: "completo", texto: "Turno completo" });
  if (c.horaFija) out.push({ k: "h", icono: "reloj", texto: "Hora puesta antes de los espacios" });
  return out;
}

function IconoMarca({ icono }: { icono: Exclude<IconoMarcaMs, "material"> }) {
  if (icono === "completo")
    return (
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <rect
          x="2"
          y="2.5"
          width="12"
          height="11"
          rx="2.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path d="M5 8h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  return <Icono nombre={icono} tamano={12} grosor={2.2} />;
}

/**
 * El chip de una cirugía de Mi servicio con el color de su ESTADO: programada (color del servicio),
 * operada (verde con ✓), suspendida (rojo), cancelada (rojo tachado). Semana: horario, nombre,
 * edad, código y procedimiento; Día: además, lo que le falta. Tocar abre la ficha;
 * arrastrar (ratón, o pulsación larga con el dedo) lo mueve o lo reordena.
 */
export function ChipMs({
  cirugia: c,
  grande = false,
  turno,
  lugar,
}: {
  cirugia: CirugiaMs;
  grande?: boolean;
  /** El turno donde está (para reordenar al soltar otro chip encima). */
  turno?: TurnoMs;
  /** «Sala 1, lunes 21, matutino, espacio 1» (para el lector de pantalla). */
  lugar: string;
}) {
  const m = useMiServicio();
  const servicio = m.lectura?.servicio;
  const horas = textoHoras(c.inicioMin, c.finMin);
  const faltaUsado = m.carga.faltaUsado.some((x) => x.cirugiaId === c.cirugiaId);
  const completo = turno?.turnoCompleto ?? c.turnoCompleto;
  const marcas = marcasChip(c, cambioTrasPublicar(m.lectura, c), completo, faltaUsado);
  const suya = c.servicioHospitalId === m.lectura?.servicio.id;
  const movible =
    suya && m.puede && !c.guardando && c.estadoChip === "programada" && c.fecha >= m.hoy;
  const arr = m.arrastrando;
  // Soltar otro chip del mismo turno encima: reordenar.
  const clave =
    turno && c.espacio !== null
      ? claveDestino(turno.salaId, turno.fecha, turno.turno, c.espacio)
      : null;
  const reordena =
    !!arr &&
    arr.tipo === "chip" &&
    arr.programacionId !== c.programacionId &&
    !!turno &&
    !turno.espacios.some((e) => e.cirugia?.guardando) &&
    turno.espacios.some((e) => e.cirugia?.programacionId === arr.programacionId);
  const nombre = c.paciente.nombre ?? c.paciente.iniciales;
  const edad = c.paciente.edad !== null ? `${c.paciente.edad} a` : null;
  const pista = [
    nombre,
    edad,
    etiquetaAlergias(c.alergias),
    horas,
    duracionCorta(c.duracionMin),
    c.guardando ? "guardando" : ESTADO[c.estadoChip],
    c.sinCodigo ? "sin código" : "",
    ...marcas.map((x) => x.texto),
  ]
    .filter(Boolean)
    .join(" · ");
  const icono =
    c.estadoChip === "operada" ? <Icono nombre="cheque" tamano={13} grosor={2.4} /> : null;
  return (
    <Tocable
      quieta={m.copia}
      className="ms-chip"
      data-ms-chip={c.programacionId}
      data-estado={c.estadoChip}
      data-grande={grande || undefined}
      data-completo={completo || undefined}
      data-ms-guardando={c.guardando ? "" : undefined}
      aria-busy={c.guardando || undefined}
      data-ms-arrastrable={movible ? `chip:${c.programacionId}` : undefined}
      data-ms-soltar={reordena && clave ? `orden|${clave}|${c.programacionId}` : undefined}
      data-ms-destino={reordena ? "ok" : undefined}
      style={estiloServicio(servicio)}
      aria-label={`${lugar}: ${pista}`}
      data-mesa-pista={pista}
      onClick={() => m.abrir({ tipo: "ficha", programacionId: c.programacionId })}
    >
      <span className="ms-chip-l1">
        <span className="ms-chip-h">
          {hhmm(c.inicioMin)}
          <span className="ms-chip-fin">–{hhmm(c.finMin - 1)}</span>
          <BurbujaAlergias alergias={c.alergias} lugar="hora" />
        </span>
        {c.guardando ? (
          <span className="ms-tag">Guardando</span>
        ) : icono || marcas.length || (grande && c.sinCodigo) ? (
          <span className="ms-chip-mk" aria-hidden="true">
            {grande && c.sinCodigo ? (
              <span className="ms-tag" data-tono="naranja">
                Sin código
              </span>
            ) : null}
            {marcas.slice(0, grande ? 4 : 2).map((x) => (
              <i key={x.k} data-marca={x.k} data-cambio-chip={x.k === "c" ? "" : undefined}>
                {x.icono === "material" ? (
                  marcaMaterial(c, faltaUsado, 15)?.nodo
                ) : (
                  <IconoMarca icono={x.icono} />
                )}
              </i>
            ))}
            {icono ? <i data-marca="ok">{icono}</i> : null}
          </span>
        ) : null}
      </span>
      {grande ? (
        <>
          <span className="ms-chip-n">
            <b>{nombre}</b>
            {edad ? <span className="ms-chip-edad"> · {edad}</span> : null}
          </span>
          <span className="ms-chip-c">
            {c.codigo ? <b className="ms-cod">{c.codigo}</b> : null}
            <PalabrasEnteras texto={c.complemento} />
          </span>
          {c.protocoloIncompleto.length ? (
            <span className="ms-chip-falta">{textoDeFalta(c.protocoloIncompleto)}</span>
          ) : null}
        </>
      ) : (
        <>
          <span className="ms-chip-n">
            <b>{nombre}</b>
            {edad ? <span className="ms-chip-edad"> · {edad}</span> : null}
          </span>
          <span className="ms-chip-c">
            {c.codigo ? <b className="ms-cod">{c.codigo}</b> : null}
            <PalabrasEnteras texto={c.complemento} />
          </span>
        </>
      )}
    </Tocable>
  );
}

/** Una suspendida o cancelada (hoy o antes): atenuada junto a su turno; no ocupa ni suma. */
export function NoRealizadaMs({ cirugia: c }: { cirugia: CirugiaMs }) {
  const m = useMiServicio();
  const texto = [
    c.estadoChip === "cancelada" ? "Cancelada" : "Suspendida",
    c.paciente.nombre ?? c.paciente.iniciales,
    etiquetaAlergias(c.alergias),
    textoHoras(c.inicioMin, c.finMin),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Tocable
      quieta={m.copia}
      className="ms-nr"
      data-estado={c.estadoChip}
      data-ms-no-realizada={c.programacionId}
      aria-label={texto}
      data-mesa-pista={texto}
      onClick={() => m.abrir({ tipo: "ficha", programacionId: c.programacionId })}
    >
      <Icono nombre={c.estadoChip === "cancelada" ? "cruz" : "pausa"} tamano={12} grosor={2.2} />
      <span>{nombreCorto(c)}</span>
    </Tocable>
  );
}

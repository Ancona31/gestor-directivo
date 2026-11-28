"use client";

import { useMemo, useState } from "react";

import {
  Calendario,
  calcularOcupacion,
  diasDeSemana,
  DURACION_POR_COMPLEJIDAD,
  RejillaQuirofano,
  TURNOS_PREDETERMINADOS,
  type CirugiaRejilla,
  type EventoCalendario,
  type EventoCirugia,
  type MovimientoEvento,
} from "@/componentes/calendario";

import {
  ASIGNACIONES,
  AUSENCIAS,
  AUSENCIAS_EVENTOS,
  CIRUGIAS,
  EVENTOS_SERVICIO,
  HOY_MUESTRA,
  QUIROFANOS,
  SEMANA,
} from "./datos";

function sumarMinutos(hhmm: string, minutos: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m + minutos;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** La rejilla es la fuente; el calendario pinta las mismas cirugías a su hora estimada. */
function aEventos(cirugias: CirugiaRejilla[]): EventoCirugia[] {
  const fechas = [...new Set(cirugias.map((c) => c.fecha))];
  const celdas = calcularOcupacion({ dias: fechas, quirofanos: QUIROFANOS, cirugias });
  const nombreQ = new Map(QUIROFANOS.map((q) => [q.id, q.nombre]));
  const salida: EventoCirugia[] = [];
  for (const celda of celdas.values()) {
    const turno = TURNOS_PREDETERMINADOS.find((t) => t.clave === celda.turno)!;
    for (const c of celda.cirugias) {
      const hora = c.horaEstimada ?? turno.inicio;
      salida.push({
        id: c.id,
        tipo: "cirugia",
        titulo: c.paciente,
        inicio: `${c.fecha}T${hora}:00`,
        fin: `${c.fecha}T${sumarMinutos(hora, c.duracionMin ?? DURACION_POR_COMPLEJIDAD[c.complejidad])}:00`,
        estado: c.estado,
        paciente: c.paciente,
        procedimiento: c.procedimiento,
        cirujano: c.cirujano,
        quirofano: nombreQ.get(c.quirofanoId) ?? c.quirofanoId,
        turno: c.turno === "vespertino" ? "vespertino" : "matutino",
        complejidad: c.complejidad,
      });
    }
  }
  return salida;
}

export function Demostracion() {
  const [cirugias, setCirugias] = useState(CIRUGIAS);
  const [semana, setSemana] = useState(SEMANA);
  const [ultimaAccion, setUltimaAccion] = useState("Toca un evento, un día o un lugar libre.");

  const eventos = useMemo<EventoCalendario[]>(
    () => [...aEventos(cirugias), ...AUSENCIAS_EVENTOS, ...EVENTOS_SERVICIO],
    [cirugias],
  );

  const alMover = ({ evento, inicio }: MovimientoEvento) => {
    if (evento.tipo !== "cirugia") return false;
    const [fecha, hora = "08:00"] = inicio.split("T");
    const turno = hora < "14:00" ? "matutino" : "vespertino";
    setCirugias((previas) => {
      const ultimo = Math.max(...previas.map((c) => c.orden));
      return previas.map((c) => (c.id === evento.id ? { ...c, fecha, turno, orden: ultimo + 1 } : c));
    });
    setUltimaAccion(`Movida: ${evento.paciente} al ${fecha}, turno ${turno}.`);
    return true;
  };

  return (
    <div className="muestra">
      <p className="muestra-accion" role="status">
        {ultimaAccion}
      </p>

      <Calendario
        eventos={eventos}
        fechaInicial={HOY_MUESTRA}
        etiqueta="Calendario del servicio"
        alElegirEvento={(e) => setUltimaAccion(`Elegido: ${e.titulo} (${e.tipo}).`)}
        alElegirFecha={(f) => setUltimaAccion(`Fecha elegida: ${f.fecha}${f.todoElDia ? " (todo el día)" : ""}.`)}
        alMoverEvento={alMover}
      />

      <RejillaQuirofano
        semana={semana}
        quirofanos={QUIROFANOS}
        cirugias={cirugias}
        ausencias={AUSENCIAS}
        asignaciones={ASIGNACIONES}
        hoy={diasDeSemana(semana).includes(HOY_MUESTRA) ? HOY_MUESTRA : undefined}
        alCambiarSemana={setSemana}
        alElegirCirugia={(c) => setUltimaAccion(`Elegida: ${c.paciente}, ${c.procedimiento}.`)}
        alElegirHueco={(h) =>
          setUltimaAccion(`Lugar libre: ${h.fecha}, ${h.quirofanoId}, ${h.turno}, posición ${h.orden}.`)
        }
      />
    </div>
  );
}

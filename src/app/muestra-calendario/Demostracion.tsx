"use client";

import { useMemo, useState } from "react";

import {
  Calendario,
  calcularOcupacion,
  DURACION_POR_COMPLEJIDAD,
  haciaCalendario,
  instanteDeParedEn,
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
  QUIROFANOS,
  SEMANA,
  ZONA_DE_MUESTRA,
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
        // La rejilla trabaja con fecha y hora de Mérida; al calendario se le
        // entregan instantes con zona, como los dará la base.
        inicio: instanteDeParedEn(c.fecha, hora, ZONA_DE_MUESTRA),
        fin: instanteDeParedEn(
          c.fecha,
          sumarMinutos(hora, c.duracionMin ?? DURACION_POR_COMPLEJIDAD[c.complejidad]),
          ZONA_DE_MUESTRA,
        ),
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

  const alMover = ({ evento, inicio, todoElDia }: MovimientoEvento) => {
    // Una cirugía siempre tiene hora: soltarla en "todo el día" se revierte.
    if (evento.tipo !== "cirugia" || todoElDia) return false;
    // `inicio` llega como instante UTC; la rejilla quiere fecha y hora de Mérida.
    const [fecha, hora = "08:00"] = haciaCalendario(inicio, false, ZONA_DE_MUESTRA).split("T");
    const turno = hora < "14:00" ? "matutino" : "vespertino";
    setCirugias((previas) => {
      const ultimo = Math.max(...previas.map((c) => c.orden));
      return previas.map((c) =>
        c.id === evento.id ? { ...c, fecha, turno, orden: ultimo + 1 } : c,
      );
    });
    setUltimaAccion(
      `Movida: ${evento.paciente} al ${fecha} ${hora.slice(0, 5)} (Mérida), turno ${turno}. Instante: ${inicio}.`,
    );
    return true;
  };

  return (
    <div className="flex flex-col gap-10">
      <p
        className="muestra-accion self-start rounded-full border border-borde bg-superficie px-4 py-2 text-nota text-texto-secundario shadow-sutil"
        role="status"
      >
        {ultimaAccion}
      </p>

      <Calendario
        eventos={eventos}
        // Un día de la semana de muestra que ya cae en diciembre: así la vista
        // de mes abre en diciembre (con el día cargado del 9) y no en noviembre.
        fechaInicial="2026-12-01"
        etiqueta="Calendario del servicio"
        alElegirEvento={(e) => setUltimaAccion(`Elegido: ${e.titulo} (${e.tipo}).`)}
        alElegirFecha={(f) =>
          setUltimaAccion(
            `Fecha elegida: ${f.fecha}${f.instante ? `, instante ${f.instante}` : " (todo el día)"}.`,
          )
        }
        alMoverEvento={alMover}
      />

      <RejillaQuirofano
        semana={semana}
        quirofanos={QUIROFANOS}
        cirugias={cirugias}
        ausencias={AUSENCIAS}
        asignaciones={ASIGNACIONES}
        alCambiarSemana={setSemana}
        alElegirCirugia={(c) => setUltimaAccion(`Elegida: ${c.paciente}, ${c.procedimiento}.`)}
        alElegirHueco={(h) =>
          setUltimaAccion(
            `Lugar libre: ${h.fecha}, ${h.quirofanoId}, ${h.turno} (${h.inicio}), posición ${h.orden}.`,
          )
        }
      />
    </div>
  );
}

import type { Tono } from "@/componentes/ui";

import type { EstadoCirugia, EventoCalendario, TipoEvento } from "./tipos";

/** Nombre del ícono; los dibuja `iconos.tsx`. */
export type NombreIcono =
  | "bisturi"
  | "ausencia"
  | "servicio"
  | "check"
  | "doble-check"
  | "alerta"
  | "cruz"
  | "persona"
  | "interrogacion";

export interface Apariencia {
  /** Clases para el evento: tipo y estado, para colorear desde CSS. */
  clases: string[];
  icono: NombreIcono;
  /** Ícono pequeño del estado, si el estado merece una marca propia. */
  iconoEstado: NombreIcono | null;
  /** Texto del estado para lectores de pantalla y la agenda. */
  etiquetaEstado: string;
  /** El estado pide atención (se pinta con el tono de aviso). */
  atencion: boolean;
  /** Tono de la `Insignia` del sistema de diseño para el estado. */
  tono: Tono;
}

export const ETIQUETA_TIPO: Record<TipoEvento, string> = {
  cirugia: "Cirugías",
  ausencia: "Ausencias",
  evento_servicio: "Eventos del servicio",
};

export const ICONO_TIPO: Record<TipoEvento, NombreIcono> = {
  cirugia: "bisturi",
  ausencia: "ausencia",
  evento_servicio: "servicio",
};

const MOTIVO: Record<string, string> = {
  vacaciones: "Vacaciones",
  incapacidad: "Incapacidad",
  permiso: "Permiso",
  comision: "Comisión",
  curso: "Curso o congreso",
  otro: "Ausencia",
};

const ESTADO_CIRUGIA: Record<
  EstadoCirugia,
  Pick<Apariencia, "iconoEstado" | "etiquetaEstado" | "atencion" | "tono">
> = {
  programada: { iconoEstado: null, etiquetaEstado: "Programada", atencion: false, tono: "neutro" },
  lista: {
    iconoEstado: "check",
    etiquetaEstado: "Lista: material confirmado",
    atencion: false,
    tono: "verde",
  },
  falta_material: {
    iconoEstado: "alerta",
    etiquetaEstado: "Falta confirmar material",
    atencion: true,
    tono: "rojo",
  },
  realizada: {
    iconoEstado: "doble-check",
    etiquetaEstado: "Realizada",
    atencion: false,
    tono: "verde",
  },
  suspendida: { iconoEstado: "cruz", etiquetaEstado: "Suspendida", atencion: true, tono: "gris" },
};

export function aparienciaDeEvento(evento: EventoCalendario): Apariencia {
  const base = ["cal-ev", `cal-ev--${evento.tipo}`, `cal-ev--${evento.estado}`];
  const icono = ICONO_TIPO[evento.tipo];
  switch (evento.tipo) {
    case "cirugia":
      return { clases: base, icono, ...ESTADO_CIRUGIA[evento.estado] };
    case "ausencia": {
      const motivo = evento.motivo ? MOTIVO[evento.motivo] : "Ausente";
      return evento.estado === "con_suplente"
        ? {
            clases: base,
            icono,
            iconoEstado: "persona",
            etiquetaEstado: `${motivo}, cubre ${evento.suplente ?? "suplente"}`,
            atencion: false,
            tono: "gris",
          }
        : {
            clases: base,
            icono,
            iconoEstado: "alerta",
            etiquetaEstado: `${motivo}, sin suplente`,
            atencion: true,
            tono: "amarillo",
          };
    }
    case "evento_servicio":
      return evento.estado === "confirmado"
        ? {
            clases: base,
            icono,
            iconoEstado: null,
            etiquetaEstado: "Confirmado",
            atencion: false,
            tono: "neutro",
          }
        : {
            clases: base,
            icono,
            iconoEstado: "interrogacion",
            etiquetaEstado: "Por confirmar",
            atencion: false,
            tono: "amarillo",
          };
  }
}

/** Solo se arrastra lo que todavía puede cambiar de fecha. */
export function esMovible(evento: EventoCalendario): boolean {
  if (evento.movible !== undefined) return evento.movible;
  if (evento.tipo === "cirugia")
    return evento.estado !== "realizada" && evento.estado !== "suspendida";
  return false;
}

/** Texto completo para lectores de pantalla y para el título emergente. */
export function descripcionDeEvento(evento: EventoCalendario): string {
  const { etiquetaEstado } = aparienciaDeEvento(evento);
  switch (evento.tipo) {
    case "cirugia":
      return `Cirugía: ${evento.paciente}, ${evento.procedimiento}. ${evento.cirujano}, ${evento.quirofano}, turno ${evento.turno}. ${etiquetaEstado}.`;
    case "ausencia":
      return `Ausencia: ${evento.persona}. ${etiquetaEstado}.`;
    case "evento_servicio":
      return `${evento.titulo}${evento.lugar ? `, ${evento.lugar}` : ""}. ${etiquetaEstado}.`;
  }
}

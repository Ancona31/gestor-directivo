/* Datos FICTICIOS para la página de muestra. Ningún nombre corresponde a una
   persona real. Semana fija (30 nov – 4 dic 2026) para que las capturas sean
   reproducibles. Los eventos con hora van como instantes UTC ("…Z"), igual
   que los `timestamptz` que entregará la base; se pintan en la hora de su zona. */

import type {
  AsignacionQuirofano,
  AusenciaRejilla,
  CirugiaRejilla,
  EventoAusencia,
  EventoServicio,
  Quirofano,
} from "@/componentes/calendario";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";

/** Aquí no hay sesión de donde sacar la zona. */
export const ZONA_DE_MUESTRA = ZONA_HORARIA;
/** La hora del servidor de la muestra: 23:30 del 30 de noviembre en su zona. */
export const INSTANTE_DE_MUESTRA = "2026-12-01T05:30:00.000Z";

export const SEMANA = "2026-11-30";

export const QUIROFANOS: Quirofano[] = [
  { id: "q1", nombre: "Quirófano 1" },
  { id: "q2", nombre: "Quirófano 2" },
];

export const MEDICOS = {
  uno: { id: "m1", nombre: "Dr. Prueba Uno" },
  dos: { id: "m2", nombre: "Dra. Prueba Dos" },
  tres: { id: "m3", nombre: "Dr. Prueba Tres" },
  cuatro: { id: "m4", nombre: "Dra. Prueba Cuatro" },
};

export const ASIGNACIONES: AsignacionQuirofano[] = [
  {
    diaSemana: 1,
    turno: "matutino",
    quirofanoId: "q1",
    cirujanoId: "m1",
    cirujano: MEDICOS.uno.nombre,
  },
  {
    diaSemana: 2,
    turno: "matutino",
    quirofanoId: "q1",
    cirujanoId: "m2",
    cirujano: MEDICOS.dos.nombre,
  },
  {
    diaSemana: 3,
    turno: "matutino",
    quirofanoId: "q2",
    cirujanoId: "m3",
    cirujano: MEDICOS.tres.nombre,
  },
  {
    diaSemana: 4,
    turno: "matutino",
    quirofanoId: "q1",
    cirujanoId: "m2",
    cirujano: MEDICOS.dos.nombre,
  },
  {
    diaSemana: 5,
    turno: "matutino",
    quirofanoId: "q1",
    cirujanoId: "m4",
    cirujano: MEDICOS.cuatro.nombre,
  },
];

export const AUSENCIAS: AusenciaRejilla[] = [
  {
    personaId: "m2",
    persona: MEDICOS.dos.nombre,
    desde: "2026-12-01",
    hasta: "2026-12-02",
    motivo: "Vacaciones",
  },
];

let n = 0;
function cx(
  fecha: string,
  quirofanoId: string,
  turno: "matutino" | "vespertino",
  medico: { id: string; nombre: string },
  procedimiento: string,
  complejidad: CirugiaRejilla["complejidad"],
  estado: CirugiaRejilla["estado"] = "programada",
): CirugiaRejilla {
  n++;
  return {
    id: `cx-${n}`,
    fecha,
    quirofanoId,
    turno,
    orden: n,
    paciente: `Paciente Prueba ${String(n).padStart(2, "0")}`,
    procedimiento,
    cirujanoId: medico.id,
    cirujano: medico.nombre,
    complejidad,
    estado,
  };
}

const { uno, dos, tres, cuatro } = MEDICOS;

export const CIRUGIAS: CirugiaRejilla[] = [
  // Lunes: completo, con lugar y aviso leve (tres menores).
  cx("2026-11-30", "q1", "matutino", uno, "Osteosíntesis de tobillo", "mayor", "lista"),
  cx("2026-11-30", "q1", "matutino", uno, "Clavo de fémur", "mayor"),
  cx("2026-11-30", "q1", "vespertino", tres, "Retiro de material", "menor", "realizada"),
  cx("2026-11-30", "q2", "matutino", cuatro, "Túnel del carpo", "menor", "lista"),
  cx("2026-11-30", "q2", "matutino", cuatro, "Quiste sinovial", "menor"),
  cx("2026-11-30", "q2", "matutino", cuatro, "Dedo en gatillo", "menor"),
  // Martes: la titular del Q1 matutino está de vacaciones; alguien la programó igual.
  cx("2026-12-01", "q1", "matutino", dos, "Placa de radio distal", "mayor", "falta_material"),
  cx("2026-12-01", "q2", "vespertino", uno, "Artroscopia de rodilla", "mayor"),
  // Miércoles: alta complejidad acompañada.
  cx("2026-12-02", "q2", "matutino", tres, "Artroplastia total de cadera", "alta", "lista"),
  cx("2026-12-02", "q2", "matutino", tres, "Curación quirúrgica", "menor"),
  // Jueves: cuatro cirugías en un turno (sobrecupo y horario excedido).
  cx("2026-12-03", "q1", "matutino", uno, "Osteosíntesis de húmero", "mayor"),
  cx("2026-12-03", "q1", "matutino", uno, "Clavo de tibia", "mayor"),
  cx(
    "2026-12-03",
    "q1",
    "matutino",
    uno,
    "Tornillos canulados de cadera",
    "mayor",
    "falta_material",
  ),
  cx("2026-12-03", "q1", "matutino", uno, "Retiro de material", "menor"),
  // Viernes: una suspendida (se ve, pero libera el lugar).
  cx("2026-12-04", "q1", "matutino", cuatro, "Osteosíntesis de clavícula", "mayor"),
  cx("2026-12-04", "q1", "matutino", cuatro, "Retiro de material", "menor", "suspendida"),
  // Miércoles 9: día cargado (8 cirugías, 2 por turno en cada quirófano) para
  // probar el «+N más» de la vista de mes.
  cx("2026-12-09", "q1", "matutino", uno, "Osteosíntesis de tobillo", "mayor"),
  cx("2026-12-09", "q1", "matutino", uno, "Retiro de material", "menor"),
  cx("2026-12-09", "q1", "vespertino", dos, "Clavo de fémur", "mayor"),
  cx("2026-12-09", "q1", "vespertino", dos, "Túnel del carpo", "menor"),
  cx("2026-12-09", "q2", "matutino", tres, "Placa de radio distal", "mayor"),
  cx("2026-12-09", "q2", "matutino", tres, "Quiste sinovial", "menor"),
  cx("2026-12-09", "q2", "vespertino", cuatro, "Artroscopia de rodilla", "mayor"),
  cx("2026-12-09", "q2", "vespertino", cuatro, "Dedo en gatillo", "menor"),
];

export const AUSENCIAS_EVENTOS: EventoAusencia[] = [
  {
    id: "au-1",
    tipo: "ausencia",
    titulo: `${MEDICOS.dos.nombre} · Vacaciones`,
    inicio: "2026-12-01",
    fin: "2026-12-03",
    todoElDia: true,
    estado: "sin_suplente",
    persona: MEDICOS.dos.nombre,
    motivo: "vacaciones",
  },
  {
    id: "au-2",
    tipo: "ausencia",
    titulo: `${MEDICOS.tres.nombre} · Comisión`,
    inicio: "2026-12-04",
    todoElDia: true,
    estado: "con_suplente",
    persona: MEDICOS.tres.nombre,
    motivo: "comision",
    suplente: MEDICOS.uno.nombre,
  },
];

export const EVENTOS_SERVICIO: EventoServicio[] = [
  {
    id: "sv-1",
    tipo: "evento_servicio",
    titulo: "Sesión COCOIT",
    inicio: "2026-12-02T21:00:00Z", // 15:00 Mérida
    fin: "2026-12-02T22:00:00Z",
    estado: "confirmado",
    categoria: "cocoit",
    lugar: "Aula 2",
  },
  {
    id: "sv-2",
    tipo: "evento_servicio",
    titulo: "Guardia · Dr. Prueba Tres",
    inicio: "2026-12-05",
    todoElDia: true,
    estado: "tentativo",
    categoria: "guardia",
  },
  {
    id: "sv-3",
    tipo: "evento_servicio",
    titulo: "Junta del servicio",
    inicio: "2026-11-30T13:00:00Z", // 07:00 Mérida
    fin: "2026-11-30T13:45:00Z",
    estado: "confirmado",
    categoria: "junta",
    lugar: "Jefatura",
  },
];

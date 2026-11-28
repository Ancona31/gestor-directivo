import type { EstadoSemaforo } from "@/componentes/ui";

/* Datos 100 % ficticios: "Paciente Prueba NN", camas 00-X, diagnósticos de ejemplo. */
export interface PacientePrueba {
  id: string;
  numero: string;
  nombre: string;
  cama: string;
  edad: number;
  sexo: "F" | "M";
  diagnostico: string;
  dias: number;
  hb: number | null;
  semaforo: EstadoSemaforo;
  faltantes: string[];
  alergia?: string;
  anticoagulante?: string;
  grave?: boolean;
  cirugiaHoy?: boolean;
}

export const pacientesPrueba: PacientePrueba[] = [
  {
    id: "p01",
    numero: "01",
    nombre: "Paciente Prueba 01",
    cama: "01",
    edad: 67,
    sexo: "F",
    diagnostico: "Diagnóstico de ejemplo A",
    dias: 4,
    hb: 11.2,
    semaforo: "verde",
    faltantes: [],
    alergia: "Sustancia ficticia X",
    cirugiaHoy: true,
  },
  {
    id: "p02",
    numero: "02",
    nombre: "Paciente Prueba 02",
    cama: "02",
    edad: 34,
    sexo: "M",
    diagnostico: "Diagnóstico de ejemplo B",
    dias: 1,
    hb: 9.1,
    semaforo: "amarillo",
    faltantes: ["Laboratorios", "Turno quirúrgico"],
  },
  {
    id: "p03",
    numero: "03",
    nombre: "Paciente Prueba 03",
    cama: "03",
    edad: 81,
    sexo: "F",
    diagnostico: "Diagnóstico de ejemplo C",
    dias: 9,
    hb: 8.0,
    semaforo: "rojo",
    faltantes: ["Hb menor a 10 g/dL"],
    anticoagulante: "Fármaco ficticio Y",
    grave: true,
  },
  {
    id: "p04",
    numero: "04",
    nombre: "Paciente Prueba 04",
    cama: "04",
    edad: 52,
    sexo: "M",
    diagnostico: "Diagnóstico de ejemplo D",
    dias: 2,
    hb: null,
    semaforo: "gris",
    faltantes: [],
  },
  {
    id: "p05",
    numero: "05",
    nombre: "Paciente Prueba 05",
    cama: "05",
    edad: 45,
    sexo: "F",
    diagnostico: "Diagnóstico de ejemplo E",
    dias: 12,
    hb: 12.4,
    semaforo: "verde",
    faltantes: [],
    alergia: "Sustancia ficticia Z",
    anticoagulante: "Fármaco ficticio Y",
    cirugiaHoy: true,
  },
  {
    id: "p06",
    numero: "06",
    nombre: "Paciente Prueba 06",
    cama: "06",
    edad: 29,
    sexo: "M",
    diagnostico: "Diagnóstico de ejemplo F",
    dias: 3,
    hb: 13.0,
    semaforo: "amarillo",
    faltantes: ["Valoración prequirúrgica"],
  },
  {
    id: "p07",
    numero: "07",
    nombre: "Paciente Prueba 07",
    cama: "07",
    edad: 73,
    sexo: "F",
    diagnostico: "Diagnóstico de ejemplo G",
    dias: 6,
    hb: 10.4,
    semaforo: "amarillo",
    faltantes: ["Material confirmado", "Ayuno"],
    alergia: "Sustancia ficticia X",
    cirugiaHoy: true,
  },
  {
    id: "p08",
    numero: "08",
    nombre: "Paciente Prueba 08",
    cama: "08",
    edad: 58,
    sexo: "M",
    diagnostico: "Diagnóstico de ejemplo H",
    dias: 1,
    hb: 14.1,
    semaforo: "verde",
    faltantes: [],
  },
  {
    id: "p09",
    numero: "09",
    nombre: "Paciente Prueba 09",
    cama: "09",
    edad: 90,
    sexo: "F",
    diagnostico: "Diagnóstico de ejemplo I",
    dias: 15,
    hb: 7.6,
    semaforo: "rojo",
    faltantes: ["Hb menor a 10 g/dL", "Valoración prequirúrgica"],
    grave: true,
  },
  {
    id: "p10",
    numero: "10",
    nombre: "Paciente Prueba 10",
    cama: "10",
    edad: 41,
    sexo: "M",
    diagnostico: "Diagnóstico de ejemplo J",
    dias: 2,
    hb: 12.0,
    semaforo: "verde",
    faltantes: [],
  },
];

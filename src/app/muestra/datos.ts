import type { EstadoSemaforo } from "@/componentes/ui";

/*
 * Datos 100 % ficticios para la muestra: "Paciente Prueba NN", NSS que
 * empiezan con 99 00 00 (no existen), médicos "Dr. Prueba …" y diagnósticos
 * "de ejemplo". Columnas según docs/especificacion/censo.md §11.
 */

export type EstadoCenso =
  | "Recién ingresado"
  | "Listo para programar"
  | "Programado"
  | "Prealta"
  | "En evolución"
  | "Listo para alta"
  | "Alta demorada";

export interface PacientePrueba {
  id: string;
  numero: string;
  nombre: string;
  /** null = en espera de asignación de cama. */
  cama: string | null;
  nss: string;
  agregado: string;
  edad: number;
  sexo: "F" | "M";
  /** Fecha de ingreso (ficticia), dd/mm. */
  ingreso: string;
  dias: number;
  diagnostico: string;
  medico: string;
  estado: EstadoCenso;
  hb: number | null;
  /** Algún laboratorio fuera de rango (además de la Hb). */
  laboratorioAlterado?: string;
  pendientes: number;
  valoraciones: string;
  semaforo: EstadoSemaforo;
  faltantes: string[];
  alergia?: string;
  anticoagulante?: string;
  grave?: boolean;
  cirugiaHoy?: boolean;
  envioTercerNivel?: string;
  sinActualizarHoy?: boolean;
  /** Fractura de cadera: horas desde el ingreso a piso. */
  horasCadera?: number;
  /** Días en el estado actual (para el pulso por tiempo en estado). */
  diasEnEstado?: number;
}

const medicos = ["Dr. Prueba Uno", "Dra. Prueba Dos", "Dr. Prueba Tres", "Dra. Prueba Cuatro"];
const letras = "ABCDEFGHIJKLMNOPQRSTUVWX";
const estados: EstadoCenso[] = [
  "Listo para programar",
  "Recién ingresado",
  "En evolución",
  "Programado",
  "Listo para alta",
  "Prealta",
  "Listo para programar",
  "Programado",
  "Alta demorada",
  "Recién ingresado",
  "En evolución",
  "Listo para alta",
];
const semaforos: EstadoSemaforo[] = ["verde", "amarillo", "rojo", "gris", "verde", "amarillo"];
const faltas = [
  [],
  ["Laboratorios", "Valoración preanestésica (VPA)"],
  ["Hb menor de 10 g/dL"],
  [],
  [],
  ["Valoración preoperatoria (VPO)"],
];
const edades = [
  67, 34, 81, 52, 45, 29, 73, 58, 90, 41, 62, 77, 38, 55, 84, 47, 69, 31, 59, 72, 26, 88, 50, 64,
];
const hbs = [
  11.2,
  9.1,
  8.0,
  null,
  12.4,
  13.0,
  10.4,
  14.1,
  7.6,
  12.0,
  11.8,
  9.6,
  13.4,
  12.9,
  8.8,
  13.7,
  10.9,
  14.6,
  11.5,
  9.9,
  15.1,
  7.9,
  12.2,
  10.1,
];

function dosDigitos(n: number) {
  return String(n).padStart(2, "0");
}

export const pacientesPrueba: PacientePrueba[] = edades.map((edad, i) => {
  const n = i + 1;
  const sexo: "F" | "M" = i % 2 === 0 ? "F" : "M";
  const anio = 2026 - edad;
  const semaforo = semaforos[i % semaforos.length];
  const dias = [4, 1, 9, 2, 12, 3, 6, 1, 15, 2, 5, 8, 1, 3, 11, 2, 7, 1, 4, 10, 2, 13, 3, 6][i];
  return {
    id: `p${dosDigitos(n)}`,
    numero: dosDigitos(n),
    nombre: `Paciente Prueba ${dosDigitos(n)}`,
    cama: n === 13 || n === 22 ? null : String(100 + n),
    nss: `990000${dosDigitos(n)}${dosDigitos((n * 37) % 100)}`,
    agregado: `${(i % 6) + 1}${sexo}${anio}${["OR", "ES", "PE"][i % 3]}`,
    edad,
    sexo,
    ingreso: `${dosDigitos(Math.max(1, 28 - dias))}/11`,
    dias,
    diagnostico: `Diagnóstico de ejemplo ${letras[i]}`,
    medico: medicos[i % medicos.length],
    estado: estados[i % estados.length],
    hb: hbs[i],
    laboratorioAlterado:
      i % 7 === 3 ? "Plaquetas 120 mil" : i % 9 === 4 ? "Glucosa 236" : undefined,
    pendientes: [0, 3, 2, 1, 0, 1, 2, 0, 4, 0, 1, 0, 2, 1, 3, 0, 0, 1, 2, 0, 0, 3, 1, 0][i],
    valoraciones:
      // VPO desde los 46 (o con crónica); la VPA, a todos (0598).
      edad > 45
        ? i % 3 === 0
          ? "VPO ✓ · VPA ✓"
          : "VPO ✓ · VPA pendiente"
        : i % 2 === 0
          ? "VPA ✓"
          : "VPA pendiente",
    semaforo,
    faltantes: faltas[i % faltas.length],
    alergia: [0, 6, 4, 15].includes(i)
      ? i === 4
        ? "Sustancia ficticia Z"
        : "Sustancia ficticia X"
      : undefined,
    anticoagulante: [2, 4, 19].includes(i) ? "Fármaco ficticio Y" : undefined,
    grave: semaforo === "rojo",
    cirugiaHoy: [0, 4, 6, 11, 17].includes(i),
    envioTercerNivel: i === 8 ? "Folio 000-PRUEBA" : undefined,
    sinActualizarHoy: [2, 8, 14].includes(i),
    horasCadera: i === 6 ? 31 : i === 14 ? 52 : undefined,
    diasEnEstado: [1, 0, 4, 1, 2, 1, 1, 0, 3, 0, 4, 2, 0, 1, 2, 0, 1, 0, 1, 3, 0, 1, 0, 1][i],
  };
});

/** Encabezado de la copia por tabuladores ("Copiar datos" y selección múltiple). */
export const ENCABEZADO_COPIA = [
  "Nombre",
  "NSS",
  "Agregado",
  "Edad",
  "Género",
  "Cama",
  "Diagnóstico",
].join("\t");

/** Datos de una fila para pegar en una hoja de cálculo, interconsulta o nota. */
export function textoCopiaPaciente(p: PacientePrueba): string {
  return [
    p.nombre,
    p.nss,
    p.agregado,
    `${p.edad}`,
    p.sexo === "F" ? "Femenino" : "Masculino",
    p.cama ?? "En espera",
    p.diagnostico,
  ].join("\t");
}

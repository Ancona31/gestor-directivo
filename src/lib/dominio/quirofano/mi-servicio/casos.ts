/**
 * Los casos numéricos de Mi servicio (miservicio-decisiones §4.1; fábrica, N = 2, umbral 180, tiempo
 * de sala 120; Sala 1 propia de TyO, matutino entre semana). Los usan las pruebas de TypeScript y están
 * replicados en la base (supabase/tests/1201_ms_programar.sql y 1202_ms_prestamos_ofrecer.sql).
 * Un préstamo libre es una fila de 120 min en su espacio (`prestamo: true`). `soloBase`: lo decide la
 * base (fecha, festivo, quién; aquí solo lo que el cálculo dice).
 */
import type { FilaMs } from "./filas";

export interface CasoMs {
  id: string;
  titulo: string;
  filas: FilaMs[];
  /** Poner una nueva (espacio o turno completo). */
  nueva?: { espacio: number; duracionMin: number } | { completo: true; duracionMin: number };
  /** Reordenar: ids en el orden final. */
  orden?: string[];
  soloBase?: boolean;
  esperado: {
    /** espacio (o id) → «HH:MM–HH:MM» */
    horas?: Record<string, string>;
    cabe?: boolean;
    mensaje?: string;
    extra?: number | null;
    extraInicio?: string;
    quedan?: number;
    /** Los espacios que se pueden prestar. */
    prestables?: number[];
  };
}

const f = (espacio: number, duracionMin: number, extra: Partial<FilaMs> = {}): FilaMs => ({
  espacio,
  duracionMin,
  turnoCompleto: false,
  horaFija: false,
  ...extra,
});
const PRESTAMO = { prestamo: true } as const;

export const CASOS_MS: CasoMs[] = [
  {
    id: "M1",
    titulo: "Programar 150 en e1",
    filas: [],
    nueva: { espacio: 1, duracionMin: 150 },
    esperado: { horas: { 1: "08:00–10:29" }, cabe: true },
  },
  {
    id: "M2",
    titulo: "M1 y luego 90 en e2",
    filas: [f(1, 150)],
    nueva: { espacio: 2, duracionMin: 90 },
    esperado: { horas: { 2: "10:30–11:59" }, cabe: true },
  },
  {
    id: "M3",
    titulo: "Turno vacío; 90 en e2 (2.º no antes de)",
    filas: [],
    nueva: { espacio: 2, duracionMin: 90 },
    esperado: { horas: { 2: "10:00–11:29" }, cabe: true },
  },
  {
    id: "M4",
    titulo: "M2 y arrastrar e2 encima de e1",
    filas: [f(1, 150, { id: "a" }), f(2, 90, { id: "b" })],
    orden: ["b", "a"],
    esperado: { horas: { b: "08:00–09:29", a: "09:30–11:59" } },
  },
  {
    id: "M5",
    titulo: "M2 y la de e1 a otro turno vacío: queda e2 sola",
    filas: [f(2, 90)],
    esperado: { horas: { 2: "10:00–11:29" } },
  },
  {
    id: "M6",
    titulo: "330 en e1: cabe justo",
    filas: [],
    nueva: { espacio: 1, duracionMin: 330 },
    esperado: { horas: { 1: "08:00–13:29" }, cabe: true },
  },
  {
    id: "M7",
    titulo: "360 en e1: no cabe",
    filas: [],
    nueva: { espacio: 1, duracionMin: 360 },
    esperado: {
      cabe: false,
      mensaje: "No cabe: terminaría a las 13:59 y el turno se aprovecha hasta las 13:30",
    },
  },
  {
    id: "M8",
    titulo: "Turno completo prestado: reserva 120, nada más cabe",
    filas: [f(1, 120, { turnoCompleto: true, ...PRESTAMO })],
    esperado: { quedan: 210, extra: null, prestables: [] },
  },
  {
    id: "M9",
    titulo: "e1 150; prestar el espacio 2: 10:30–12:29",
    filas: [f(1, 150), f(2, 120, PRESTAMO)],
    esperado: { horas: { 2: "10:30–12:29" }, prestables: [] },
  },
  {
    id: "M10",
    titulo: "M9; otro servicio aparta ese espacio con 90",
    filas: [f(1, 150)],
    nueva: { espacio: 2, duracionMin: 90 },
    esperado: { horas: { 2: "10:30–11:59" }, cabe: true },
  },
  {
    id: "M11",
    titulo: "M9; recuperar: e2 vuelve a «+»",
    filas: [f(1, 150)],
    esperado: { extra: null, prestables: [2] },
  },
  {
    id: "M12",
    titulo: "e1 60 + préstamo e2 (120): sobran 150, sin extra",
    filas: [f(1, 60), f(2, 120, PRESTAMO)],
    esperado: { extra: null, quedan: 150 },
  },
  {
    id: "M13",
    titulo: "e1 60 + e2 60: sobran 210, extra e3 a las 10:00",
    filas: [f(1, 60), f(2, 60)],
    esperado: { extra: 3, extraInicio: "10:00" },
  },
  {
    id: "M14",
    titulo: "Hora fija 09:00–11:00 en e1 y 120 en e2",
    filas: [f(1, 120, { horaFija: true, inicioMin: 540, finMin: 660 })],
    nueva: { espacio: 2, duracionMin: 120 },
    esperado: { horas: { 1: "09:00–10:59", 2: "11:00–12:59" }, cabe: true },
  },
  {
    id: "M15",
    titulo: "M14 y arrastrar la vieja a e2: deja la hora fija",
    filas: [
      f(1, 120, { id: "vieja", horaFija: true, inicioMin: 540, finMin: 660 }),
      f(2, 120, { id: "nueva" }),
    ],
    orden: ["nueva", "vieja"],
    esperado: { horas: { nueva: "08:00–09:59", vieja: "10:00–11:59" } },
  },
  { id: "M16", titulo: "Lunes festivo: pide confirmar", filas: [], soloBase: true, esperado: {} },
];

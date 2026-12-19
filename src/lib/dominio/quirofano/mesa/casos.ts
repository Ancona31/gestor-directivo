/**
 * Los 22 casos numéricos de mesa-decisiones §4.8 (fábrica, N = 2, umbral 180) como datos. Los usan
 * las pruebas de TypeScript y están replicados en `supabase/tests/1150_mesa_calculo.sql` (la base).
 * 20–22 dependen de la base (bloqueo, «no autorizar», dos sesiones a la vez): aquí solo lo que el
 * cálculo puede decir (el bloqueo cuenta en la suma) y `soloBase` para lo demás.
 */
import type { FilaTurno } from "./cadena";
import type { HorarioTurno, Jornada, Turno } from "./tipos";

export interface CasoMesa {
  n: number;
  titulo: string;
  turno: Turno;
  jornada: Jornada;
  /** Horario propio de la sala (si no, el de fábrica). */
  horario?: HorarioTurno;
  /** Lo que ya está en el turno (un bloqueo cuenta como una fila sin hora fija). */
  filas: FilaTurno[];
  nueva?: { espacio: number; duracionMin: number } | { completo: true; duracionMin: number };
  quien?: "jefe" | "moderador";
  soloBase?: boolean;
  esperado: {
    /** espacio → «HH:MM–HH:MM» */
    horas?: Record<number, string>;
    cabe?: boolean;
    mensaje?: string;
    extra?: number | null;
    extraInicio?: string;
    quedan?: number;
    error?: string;
  };
}

const f = (espacio: number, duracionMin: number, extra: Partial<FilaTurno> = {}): FilaTurno => ({
  espacio,
  duracionMin,
  turnoCompleto: false,
  horaFija: false,
  ...extra,
});

export const CASOS_MESA: CasoMesa[] = [
  {
    n: 1,
    titulo: "Matutino vacío; 180 en el espacio 1",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [],
    nueva: { espacio: 1, duracionMin: 180 },
    esperado: { horas: { 1: "08:00–10:59" }, cabe: true },
  },
  {
    n: 2,
    titulo: "Matutino vacío; 120 en el espacio 2",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [],
    nueva: { espacio: 2, duracionMin: 120 },
    esperado: { horas: { 2: "10:00–11:59" }, cabe: true },
  },
  {
    n: 3,
    titulo: "Caso 2 y luego 120 en el 1",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(2, 120)],
    nueva: { espacio: 1, duracionMin: 120 },
    esperado: { horas: { 1: "08:00–09:59", 2: "10:00–11:59" }, cabe: true },
  },
  {
    n: 4,
    titulo: "Caso 2 y luego 180 en el 1: el 2 se recorre",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(2, 120)],
    nueva: { espacio: 1, duracionMin: 180 },
    esperado: { horas: { 1: "08:00–10:59", 2: "11:00–12:59" }, cabe: true },
  },
  {
    n: 5,
    titulo: "Caso 2 y luego 240 en el 1 (jefe): no cabe",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(2, 120)],
    nueva: { espacio: 1, duracionMin: 240 },
    quien: "jefe",
    esperado: {
      cabe: false,
      mensaje: "No cabe: terminaría a las 13:59 y el turno se aprovecha hasta las 13:30",
    },
  },
  {
    n: 6,
    titulo: "Caso 5 por el moderador: confirma y queda forzada",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(2, 120)],
    nueva: { espacio: 1, duracionMin: 240 },
    quien: "moderador",
    esperado: { cabe: false, mensaje: "Terminaría a las 13:59" },
  },
  {
    n: 7,
    titulo: "e1 60 + e2 60 (sobra 210): extra a las 10:00",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 60), f(2, 60)],
    esperado: { extra: 3, extraInicio: "10:00", quedan: 210 },
  },
  {
    n: 8,
    titulo: "e1 75 + e2 75 (sobra 180): sin extra (estricto)",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 75), f(2, 75)],
    esperado: { extra: null, quedan: 180 },
  },
  {
    n: 9,
    titulo: "Caso 7 + extra 30 (sobra 180): no aparece otro",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 60), f(2, 60), f(3, 30)],
    esperado: { extra: null },
  },
  {
    n: 10,
    titulo: "Caso 7 + extra 60 (sobra 150): no aparece otro",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 60), f(2, 60), f(3, 60)],
    esperado: { extra: null },
  },
  {
    n: 11,
    titulo: "60 + 60 + extra 20 (sobra 190): espacio 4 a las 10:20",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 60), f(2, 60), f(3, 20)],
    esperado: { extra: 4, extraInicio: "10:20", horas: { 3: "10:00–10:19" } },
  },
  {
    n: 12,
    titulo: "Turno completo 300 en matutino vacío",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [],
    nueva: { completo: true, duracionMin: 300 },
    esperado: { horas: { 1: "08:00–12:59" }, cabe: true, extra: null },
  },
  {
    n: 13,
    titulo: "Turno completo con algo en el espacio 1",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 60)],
    nueva: { completo: true, duracionMin: 200 },
    esperado: { error: "Turno completo solo con el turno vacío" },
  },
  {
    n: 14,
    titulo: "Nocturno vacío; 120 en el espacio 2 (cruza la medianoche)",
    turno: "nocturno",
    jornada: "entre_semana",
    filas: [],
    nueva: { espacio: 2, duracionMin: 120 },
    esperado: { horas: { 2: "23:00–00:59" }, cabe: true },
  },
  {
    n: 15,
    titulo: "Nocturno: 600 en el 1 cabe (fin 07:00 = F)",
    turno: "nocturno",
    jornada: "entre_semana",
    filas: [],
    nueva: { espacio: 1, duracionMin: 600 },
    quien: "jefe",
    esperado: { horas: { 1: "21:00–06:59" }, cabe: true },
  },
  {
    n: 16,
    titulo: "Vespertino: e1 300 + e2 60 no cabe para el jefe",
    turno: "vespertino",
    jornada: "entre_semana",
    filas: [f(1, 300)],
    nueva: { espacio: 2, duracionMin: 60 },
    quien: "jefe",
    esperado: {
      horas: { 1: "15:00–19:59", 2: "20:00–20:59" },
      cabe: false,
      mensaje: "No cabe: terminaría a las 20:59 y el turno se aprovecha hasta las 20:30",
    },
  },
  {
    n: 17,
    titulo: "Sábado matutino: mismos valores, rótulo «Mañana»",
    turno: "matutino",
    jornada: "acumulada",
    filas: [],
    nueva: { espacio: 1, duracionMin: 60 },
    esperado: { horas: { 1: "08:00–08:59" }, cabe: true },
  },
  {
    n: 18,
    titulo: "Sala con horario propio (07:00, fin 13:00, 2.º 09:00); 90 en el 2",
    turno: "matutino",
    jornada: "entre_semana",
    horario: {
      papelInicio: "06:30",
      papelFin: "14:00",
      primera: "07:00",
      fin: "13:00",
      segundo: "09:00",
    },
    filas: [],
    nueva: { espacio: 2, duracionMin: 90 },
    esperado: { horas: { 2: "09:00–10:29" }, cabe: true },
  },
  {
    n: 19,
    titulo: "«Mi servicio» puso 09:00–11:00 (hora fija) en el 1; 120 en el 2",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 120, { horaFija: true, inicioMin: 540, finMin: 660 })],
    nueva: { espacio: 2, duracionMin: 120 },
    esperado: { horas: { 1: "09:00–10:59", 2: "11:00–12:59" }, cabe: true },
  },
  {
    n: 20,
    titulo: "Extemporáneo: el lugar viejo bloqueado cuenta 120 en la suma y para el extra",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [f(1, 120)],
    nueva: { espacio: 2, duracionMin: 60 },
    esperado: { quedan: 210, extra: null, horas: { 2: "10:00–10:59" } },
  },
  {
    n: 21,
    titulo: "Caso 20, «No autorizar»: vuelve a su lugar con la misma hora (base)",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [],
    soloBase: true,
    esperado: {},
  },
  {
    n: 22,
    titulo: "Dos jefes tocan el mismo «+» a la vez: entra el primero (base)",
    turno: "matutino",
    jornada: "entre_semana",
    filas: [],
    soloBase: true,
    esperado: {},
  },
];

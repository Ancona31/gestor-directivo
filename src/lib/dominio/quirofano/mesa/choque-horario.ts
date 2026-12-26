/**
 * Horario, reglas y nombre de la sala que otra persona ya cambió (1376): el borrador que conserva lo escrito y lo visto
 * aunque la pantalla se vuelva a leer, y cómo se dice. Puro.
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import {
  JORNADAS,
  mismosHorarios,
  NOMBRE_JORNADA,
  textoExtra,
  textoTiempoSala,
  type HorariosPorTurno,
} from "./configuracion";
import { rotuloTurno, TURNOS } from "./horario";
import type { HorarioTurno, Jornada, Turno } from "./tipos";

/** «entre_semana:matutino:primera» → «08:00». */
export type Horas = Record<string, string>;
/** Lo que se manda a la base: las horas que se tocaron, si la sala ya tenía el suyo, o el horario que se quita. */
export interface HorarioVisto {
  [hora: string]: string | boolean | Horas | undefined;
  propio?: boolean;
  horario?: Horas;
}

const NOMBRE_HORA: Record<keyof HorarioTurno, string> = {
  papelInicio: "en papel empieza",
  papelFin: "en papel termina",
  primera: "primera cirugía",
  fin: "fin aprovechable",
  segundo: "2.º no antes de",
};

export function horasDe(h: HorariosPorTurno): Horas {
  const r: Horas = {};
  for (const j of JORNADAS)
    for (const t of TURNOS)
      for (const k of Object.keys(NOMBRE_HORA) as (keyof HorarioTurno)[])
        r[`${j}:${t}:${k}`] = h[j][t][k];
  return r;
}
function conHoras(h: HorariosPorTurno, horas: Horas): HorariosPorTurno {
  const r = structuredClone(h);
  for (const [clave, v] of Object.entries(horas)) {
    const [j, t, k] = clave.split(":") as [Jornada, Turno, keyof HorarioTurno];
    if (r[j]?.[t] && k in NOMBRE_HORA) r[j][t][k] = v;
  }
  return r;
}

/** Lo que se está editando. */
export interface BorradorHorario {
  valor: HorariosPorTurno;
  /** Lo último leído. */
  leido: HorariosPorTurno;
  /** Solo lo que se tocó, como se veía al tocarlo. */
  visto: Horas;
}
export const abrirBorrador = (h: HorariosPorTurno): BorradorHorario => ({
  valor: h,
  leido: h,
  visto: {},
});
export const tocado = (b: BorradorHorario) => Object.keys(b.visto).length > 0;

export function editarBorrador(b: BorradorHorario, valor: HorariosPorTurno): BorradorHorario {
  const [antes, nuevas, leidas] = [horasDe(b.valor), horasDe(valor), horasDe(b.leido)];
  const visto = { ...b.visto };
  for (const k of Object.keys(nuevas)) {
    if (nuevas[k] !== antes[k]) visto[k] ??= leidas[k];
    if (nuevas[k] === leidas[k]) delete visto[k];
  }
  return { ...b, valor, visto };
}

/** Otra lectura: lo que no se ha tocado se pone al día; lo escrito se queda, con lo que se veía al tocarlo. */
export function releerBorrador(b: BorradorHorario, leido: HorariosPorTurno): BorradorHorario {
  if (mismosHorarios(b.leido, leido)) return b;
  const [mias, leidas] = [horasDe(b.valor), horasDe(leido)];
  const visto = Object.fromEntries(Object.entries(b.visto).filter(([k]) => mias[k] !== leidas[k]));
  const escritas = Object.fromEntries(Object.keys(visto).map((k) => [k, mias[k]]));
  return { valor: conHoras(leido, escritas), leido, visto };
}

/** «Dejar lo de ahora»: esa hora queda como la puso la otra persona; lo demás que se escribió sigue. */
export function dejarLoDeAhora(b: BorradorHorario, dato: DatoCambiado): BorradorHorario {
  if (typeof dato.ahora !== "string" || !(dato.dato in b.visto)) return b;
  const visto = { ...b.visto };
  delete visto[dato.dato];
  const hora = { [dato.dato]: dato.ahora };
  return { valor: conHoras(b.valor, hora), leido: conHoras(b.leido, hora), visto };
}

/** «Matutino · primera cirugía»; en fin de semana, con su jornada. */
function nombreHora(clave: string): string {
  const [j, t, k] = clave.split(":") as [Jornada, Turno, keyof HorarioTurno];
  const turno = `${rotuloTurno(t, j)} · ${NOMBRE_HORA[k]}`;
  return j === "acumulada" ? `${NOMBRE_JORNADA[j]} · ${turno}` : turno;
}

export function textosDeHorario(
  c: DatoCambiado,
  mio: HorariosPorTurno,
  visto: Visto<HorarioVisto>,
  /** «Horario del hospital» o «Horario de la Sala 1». */
  de: string,
) {
  if (c.dato === "propio")
    return {
      titulo: "La sala ya no tiene horario propio",
      ahora: "Igual que el hospital",
      tuyo: "Horario propio",
      textoDejar: "Dejar el del hospital",
      textoPoner: "Poner el horario propio",
      descripcion: de,
    };
  if (c.dato === "horario") {
    // Al quitarlo todo: qué horas son otras, tres a lo más.
    const ahora = c.ahora && typeof c.ahora === "object" ? (c.ahora as Horas) : {};
    const otras = Object.keys(ahora).filter((k) => ahora[k] !== visto.horario?.[k]);
    return {
      titulo: "El horario propio ya cambió",
      ahora:
        [
          ...otras.slice(0, 3).map((k) => `${nombreHora(k)}: ${ahora[k]}`),
          ...(otras.length > 3 ? [`y ${otras.length - 3} más`] : []),
        ].join("\n") || "Horario propio",
      tuyo: "Igual que el hospital",
      textoDejar: "Dejar el horario propio",
      textoPoner: "Poner el del hospital",
      descripcion: de,
    };
  }
  const tuya = horasDe(mio)[c.dato] ?? "";
  const ahora = typeof c.ahora === "string" ? c.ahora : "";
  return {
    titulo: "Esa hora ya cambió",
    ahora,
    tuyo: tuya,
    alAbrir: `Al abrir decía ${String(visto[c.dato] ?? "otra")}`,
    textoDejar: `Dejar ${ahora}`,
    textoPoner: `Poner ${tuya}`,
    descripcion: `${de} · ${nombreHora(c.dato)}`,
  };
}

// ── Reglas de los espacios ──
export interface ReglasVistas {
  espacios?: number;
  extra?: number;
  tiempo_sala?: number;
}
const REGLA: Record<keyof ReglasVistas, { nombre: string; escribir: (n: number) => string }> = {
  espacios: { nombre: "Espacios por turno", escribir: String },
  extra: { nombre: "Espacio extra si sobran más de", escribir: textoExtra },
  tiempo_sala: { nombre: "Tiempo de sala", escribir: textoTiempoSala },
};

export function textosDeRegla(c: DatoCambiado, mia: number, visto: Visto<ReglasVistas>) {
  const { nombre, escribir } = REGLA[c.dato as keyof ReglasVistas];
  const ahora = escribir(Number(c.ahora));
  return {
    titulo: "Esa regla ya cambió",
    ahora,
    tuyo: escribir(mia),
    alAbrir: `Al abrir decía ${escribir(visto[c.dato as keyof ReglasVistas] ?? 0)}`,
    textoDejar: `Dejar ${ahora}`,
    textoPoner: `Poner ${escribir(mia)}`,
    descripcion: nombre,
  };
}

// ── Nombre de la sala ──
export const vistoDelNombre = (nombre: string): Visto<{ nombre: string }> => congelar({ nombre });

export function textosDelNombre(c: DatoCambiado, mio: string, alAbrir: string) {
  const ahora = String(c.ahora ?? "");
  return {
    titulo: "El nombre ya cambió",
    ahora,
    tuyo: mio,
    alAbrir: `Al abrir decía ${alAbrir}`,
    textoDejar: "Dejar el de ahora",
    textoPoner: "Poner el mío",
    descripcion: "Nombre de la sala",
  };
}

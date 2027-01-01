/**
 * Lo que cada pantalla del piso mira del registro de cambios (fase 3, docs/propuestas/
 * fase-3-registro-de-cambios.md §4). Lo puro: la regla de qué le importa a quién.
 */
import type { Lote } from "./aplicador";
import type { Cambio, Clase } from "./cursor";
import type { LoQueCambio } from "./desde";

/** Las de un paciente: su sujeto es el internamiento. */
const DE_UN_PACIENTE: ReadonlySet<Clase> = new Set(["paciente", "pendiente", "pase", "estudio"]);

/**
 * Lo que se anota para todo el hospital, también cuando lo mueve otro servicio. Ninguna pantalla del piso
 * lo mira: las cirugías de sus pacientes, y las suyas sin internamiento, llegan además como `paciente`.
 */
export const DE_TODO_EL_HOSPITAL = [
  "cirugia",
  "operado",
  "sala",
  "junta",
] as const satisfies readonly Clase[];

/** Las clases de cada pantalla. Lo que cambia con el reloj no se anota: cada pantalla tiene el suyo. */
const PENDIENTES = ["paciente", "pendiente", "estudio", "guardia", "ajuste"] as const;
export const CLASES_DE = {
  censo: [...PENDIENTES, "persona"],
  /** La persona, por la guardia: una ausencia cambia quién cubre. */
  hoy: [...PENDIENTES, "pase", "persona"],
  pase: [...PENDIENTES, "pase", "material"],
  pendientes: PENDIENTES,
  /**
   * El marco del piso en una pantalla de Quirófano, mientras ella oye lo suyo por su propio canal: lo de
   * sus pacientes (que dice también lo de sus cirugías y su material) y lo del servicio.
   */
  quirofano: [
    "paciente",
    "pendiente",
    "pase",
    "estudio",
    "guardia",
    "persona",
    "ajuste",
    "atencion",
  ],
  /**
   * Las de Quirófano, cuando leen por el registro: lo suyo y lo de sus pacientes. Las compara con las
   * tablas de cada lectura la prueba 1552. `operado`, el paciente de una cirugía, solo lo oyen las que
   * enseñan los de otros servicios: Mi servicio sabe de los suyos por `paciente`, sin releerse entera.
   */
  miServicio: [
    "cirugia",
    "sala",
    "junta",
    "paciente",
    "pendiente",
    "estudio",
    "material",
    "guardia",
    "ajuste",
    "atencion",
  ],
  /** Quiénes operan: viene solo con la página. */
  cirujanos: ["persona"],
  mesa: [
    "cirugia",
    "operado",
    "sala",
    "junta",
    "paciente",
    "pendiente",
    "estudio",
    "material",
    "persona",
    "guardia",
    "ajuste",
    "aviso",
  ],
  oficial: ["cirugia", "operado", "sala", "junta", "paciente"],
  configuracionQuirofano: ["sala", "junta", "cirugia", "operado", "ajuste"],
  /** El encabezado de la junta. */
  ciclo: ["junta", "cirugia", "sala"],
  /** Las que enseñan un poco de todo (tablero del jefe, atención a familiares). */
  todas: [...PENDIENTES, "pase", "material", "persona", "acceso", "atencion"],
  /** Las piezas que se leen aparte en cualquier pantalla. */
  asignados: ["pendiente", "paciente", "estudio"],
  series: ["pendiente", "paciente"],
} as const satisfies Record<string, readonly Clase[]>;
export type PantallaQueMira = keyof typeof CLASES_DE;

export const interesaA = (pantalla: PantallaQueMira) => {
  const suyas: ReadonlySet<Clase> = new Set(CLASES_DE[pantalla]);
  return (c: Cambio) => suyas.has(c.clase);
};

/** El internamiento que cambió, o null si no es de uno. */
export const estanciaDe = (c: Cambio): string | null =>
  DE_UN_PACIENTE.has(c.clase) ? c.sujeto : null;

/** De quiénes cambió algo, si todo lo que cambió es de pacientes con nombre; si no, null. */
export function soloDePacientes(c: LoQueCambio): ReadonlySet<string> | null {
  if (c === "todo") return null;
  const suyas = c.map(estanciaDe);
  return suyas.every((e) => e !== null) ? new Set(suyas) : null;
}

/** ¿Le toca a una ficha abierta? (a la de ese paciente, o a todas si no dice de quién). */
export const esDeUnPaciente = (c: Cambio): boolean => DE_UN_PACIENTE.has(c.clase);

/** De quiénes hay que volver a leer lo que la ficha lee aparte. */
export function pacientesDe(c: LoQueCambio): Lote {
  if (c === "todo") return "todos";
  const suyos = c.filter(esDeUnPaciente);
  return suyos.some((x) => x.sujeto === null)
    ? "todos"
    : new Set(suyos.flatMap((x) => x.sujeto ?? []));
}

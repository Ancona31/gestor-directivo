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
export const DE_TODO_EL_HOSPITAL = ["cirugia", "sala", "junta"] as const satisfies readonly Clase[];

/** Las clases de cada pantalla. Lo que cambia con el reloj no se anota: cada pantalla tiene el suyo. */
const PENDIENTES = ["paciente", "pendiente", "estudio", "guardia", "ajuste"] as const;
export const CLASES_DE = {
  censo: [...PENDIENTES, "persona"],
  /** La persona, por la guardia: una ausencia cambia quién cubre. */
  hoy: [...PENDIENTES, "pase", "persona"],
  pase: [...PENDIENTES, "pase", "material"],
  pendientes: PENDIENTES,
  /**
   * Quirófano oye lo suyo por su propio canal; de aquí, lo de sus pacientes (que dice también lo de sus
   * cirugías y su material) y lo del servicio.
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
  /** Las que enseñan un poco de todo (tablero del jefe, atención a familiares). */
  todas: [...PENDIENTES, "pase", "material", "persona", "acceso", "atencion"],
  /** Las piezas que se leen aparte en cualquier pantalla. De un paciente, solo si está en su lista (`interesaASuLista`). */
  asignados: ["asignado", "pendiente", "paciente", "estudio"],
  series: ["serie", "pendiente", "paciente"],
} as const satisfies Record<string, readonly Clase[]>;
export type PantallaQueMira = keyof typeof CLASES_DE;

export const interesaA = (pantalla: PantallaQueMira) => {
  const suyas: ReadonlySet<Clase> = new Set(CLASES_DE[pantalla]);
  return (c: Cambio) => suyas.has(c.clase);
};

/**
 * Una lista corta (lo asignado a mí, las series) solo se vuelve a leer por sus pacientes: casi todo lo que se guarda es
 * de otros. Lo que entra a la lista o vuelve a ella tiene su propia clase. `suyos` null: aún no se sabe quiénes son.
 */
export const interesaASuLista =
  (pantalla: PantallaQueMira, suyos: () => ReadonlySet<string> | null) => (c: Cambio) => {
    if (!interesaA(pantalla)(c)) return false;
    const estancia = estanciaDe(c);
    return estancia === null || (suyos()?.has(estancia) ?? true);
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

/**
 * Lo que cada pantalla del piso mira del registro de cambios (fase 3, docs/propuestas/
 * fase-3-registro-de-cambios.md §4). Lo puro: la regla de qué le importa a quién.
 */
import type { Lote } from "./aplicador";
import type { Cambio, Clase } from "./cursor";
import type { LoQueCambio, Puente } from "./desde";

/** Las de un paciente: su sujeto es el internamiento. */
const DE_UN_PACIENTE: ReadonlySet<Clase> = new Set([
  "paciente",
  "pendiente",
  "tarea",
  "pase",
  "estudio",
  "tratante",
]);

/** Del servicio entero, y no sale en ningún renglón: viene con lo demás de la pantalla (1581 lo comprueba en la base). */
const DE_NINGUN_RENGLON: ReadonlySet<Clase> = new Set(["guardia"]);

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
const PENDIENTES = [
  "paciente",
  "pendiente",
  "tarea",
  "estudio",
  "guardia",
  "tratante",
  "ajuste",
] as const;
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
    "tarea",
    "pase",
    "estudio",
    "guardia",
    "tratante",
    "persona",
    "ajuste",
    "atencion",
  ],
  /**
   * Las de Quirófano, cuando leen por el registro: lo suyo y lo de sus pacientes. Las compara con las
   * tablas de cada lectura la prueba 1557. `operado`, el paciente de una cirugía, lo oyen las que
   * enseñan los de otros servicios. Mi servicio no se relee con él: de los suyos sabe por `paciente`, y lo
   * de otros solo sale en su franja (`franjaOficial`), que se lee aparte. Ninguna oye `tarea`: los
   * pendientes que no enseñan.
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
  /**
   * La franja «Liberar la de mañana» en Mi servicio: pacientes de todo el hospital. Lo demás que enseña
   * (cirugías, salas, junta) ya relee la pantalla, entera o solo a quienes cambiaron, y ella con la pantalla.
   */
  franjaOficial: ["operado"],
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
    "tratante",
    "ajuste",
    "aviso",
  ],
  oficial: ["cirugia", "operado", "sala", "junta", "paciente"],
  configuracionQuirofano: ["sala", "junta", "cirugia", "operado", "ajuste"],
  /** El encabezado de la junta. */
  ciclo: ["junta", "cirugia", "sala"],
  /** Las que enseñan un poco de todo (tablero del jefe, atención a familiares). */
  todas: [...PENDIENTES, "pase", "material", "persona", "acceso", "atencion"],
  /** Las piezas que se leen aparte en cualquier pantalla. De un paciente, solo si está en su lista (`interesaASuLista`). */
  asignados: ["asignado", "pendiente", "tarea", "paciente", "estudio"],
  series: ["serie", "pendiente", "tarea", "paciente"],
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

/**
 * De quiénes cambió algo, si no cambió nada que salga en los renglones de otros; si no, null. Ninguno: solo cambió algo
 * del servicio entero, que se lee sin renglones.
 */
export function soloDePacientes(c: LoQueCambio): ReadonlySet<string> | null {
  if (c === "todo") return null;
  const suyas = c.filter((x) => !DE_NINGUN_RENGLON.has(x.clase)).map(estanciaDe);
  return suyas.every((e) => e !== null) ? new Set(suyas) : null;
}

/** Las que dicen de quién son con un internamiento o una cirugía. */
const CON_RENGLON: ReadonlySet<Clase> = new Set<Clase>([
  "cirugia",
  "paciente",
  "pendiente",
  "estudio",
  "material",
]);
/** Con más, la lectura corta cuesta casi lo que la completa. */
const RENGLONES_MAXIMO = 8;

/**
 * Mi servicio: a quiénes y en qué días hay que volver a leer, si con eso basta. null: cambió algo que no es de
 * alguien (una sala, la junta, un ajuste, lo publicado) o no se sabe de quién; se lee completo. La regla es la
 * misma de la prueba 1579 de la base, que la compara con la lectura completa.
 */
export function renglonesDe(c: LoQueCambio): { ids: string[]; dias: string[] } | null {
  if (c === "todo") return null;
  // Una cirugía sin internamiento se anota también como `paciente` sin decir de quién: ella sí lo dice.
  const hayCirugia = c.some((x) => x.clase === "cirugia" && x.sujeto !== null);
  const suyos = c.filter((x) => !(hayCirugia && x.clase === "paciente" && x.sujeto === null));
  if (!suyos.length || suyos.some((x) => !CON_RENGLON.has(x.clase) || x.sujeto === null))
    return null;
  const unicos = (v: (string | null)[]) => [...new Set(v.flatMap((x) => x ?? []))];
  const ids = unicos(suyos.map((x) => x.sujeto));
  const dias = unicos(suyos.map((x) => x.dia));
  return ids.length > RENGLONES_MAXIMO || dias.length > RENGLONES_MAXIMO ? null : { ids, dias };
}

/** De lo que cambió, lo que no trae una lectura de esos renglones y esos días. */
export function loQueNoTraen(
  c: LoQueCambio,
  leido: { ids: string[]; dias: string[] },
): LoQueCambio {
  if (c === "todo") return c;
  const trae = (x: Cambio) =>
    CON_RENGLON.has(x.clase) &&
    x.sujeto !== null &&
    leido.ids.includes(x.sujeto) &&
    (x.dia === null || leido.dias.includes(x.dia));
  const hayCirugia = c.some((x) => x.clase === "cirugia" && x.sujeto !== null);
  return c.filter((x) => !trae(x) && !(hayCirugia && x.clase === "paciente" && x.sujeto === null));
}

/** Lo que se dice al terminar de leerlos: qué más cambió, o true si no se sabe. */
export const puenteDe = (
  desde: string | null,
  cambios: { cursor: string; de: LoQueCambio } | undefined,
  leido: { ids: string[]; dias: string[] },
): Puente | true =>
  desde && cambios
    ? { desde, cursor: cambios.cursor, otros: loQueNoTraen(cambios.de, leido) }
    : true;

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

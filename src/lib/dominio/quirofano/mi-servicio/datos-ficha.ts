/**
 * Cirujano, sangre y notas de la ficha de «Mi servicio» (1460): qué se vio al abrir, qué tocó la persona y cómo se
 * dice en la tarjeta cuando otra ya cambió lo mismo. Puro. La regla que manda es la de la base (`fn_ms_datos`).
 */
import {
  congelar,
  juntarTextos,
  type Choque,
  type DatoCambiado,
  type Visto,
} from "@/lib/dominio/guardado";
import { esTipoSangre, textoSangre } from "@/lib/dominio/quirofano/sangre";
import type { CirugiaMs } from "./tipos";

/** Con los nombres que usa la base en lo visto y en el choque. */
export interface DatosFicha {
  cirujano: string | null;
  sangre: { paquetes: number; tipo: string } | null;
  notas: string | null;
}
export type DatoFicha = keyof DatosFicha;
const DATOS: readonly DatoFicha[] = ["cirujano", "sangre", "notas"];
export const MAX_NOTAS = 500;

export const datosDeFicha = (
  c: Pick<CirugiaMs, "cirujanoId" | "sangre" | "notas">,
): DatosFicha => ({
  cirujano: c.cirujanoId ?? null,
  sangre: c.sangre ? { paquetes: c.sangre.paquetes, tipo: c.sangre.tipo } : null,
  notas: c.notas ?? null,
});

export function mismoDato<K extends DatoFicha>(dato: K, a: DatosFicha[K], b: DatosFicha[K]) {
  if (dato === "notas") return ((a as string | null) ?? "").trim() === ((b as string) ?? "").trim();
  if (dato === "cirujano") return a === b;
  const [x, y] = [a as DatosFicha["sangre"], b as DatosFicha["sangre"]];
  return x?.paquetes === y?.paquetes && x?.tipo === y?.tipo;
}

/** Lo visto, solo de lo que la persona cambió: es lo que se manda. Vacío: no tocó nada. */
export function vistoDeLoTocado(
  visto: Visto<DatosFicha>,
  nuevo: DatosFicha,
): Visto<Partial<DatosFicha>> {
  return congelar(
    Object.fromEntries(
      DATOS.filter((d) => !mismoDato(d, visto[d], nuevo[d])).map((d) => [d, visto[d]]),
    ) as Partial<DatosFicha>,
  );
}

/** Forma de un «visto» que llega de la pantalla. */
export function vistoValido(v: unknown): v is Visto<Partial<DatosFicha>> {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).every((k) => (DATOS as readonly string[]).includes(k))
  );
}

/** La tarjeta dice un dato a la vez: el primero; si hay otro, la base lo dice al volver a guardar. */
export function unDato(choque: Choque): { choque: Choque; cambiado: DatoCambiado } | null {
  if (choque.tipo === "egresado") return null;
  const cambiado = DATOS.flatMap((d) => choque.datos.filter((x) => x.dato === d))[0];
  return cambiado ? { choque: { ...choque, datos: [cambiado] }, cambiado } : null;
}

const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Cómo se escribe un valor; vacío si no hay. */
export function escribirDato(
  dato: string,
  valor: unknown,
  nombreDe: (id: string) => string,
): string {
  if (dato === "cirujano") return typeof valor === "string" ? nombreDe(valor) : "Sin asignar";
  if (dato === "sangre") {
    const s = valor as DatosFicha["sangre"];
    if (!s) return "Sin sangre";
    const tipo = esTipoSangre(String(s.tipo)) ? s.tipo : "sin_tipificar";
    return textoSangre({ paquetes: s.paquetes, tipo: tipo as "sin_tipificar" }).replace(
      /^Sangre: /,
      "",
    );
  }
  return typeof valor === "string" ? valor.trim() : "";
}

export interface TextosDelChoque {
  titulo: string;
  tuyo: string;
  alAbrir?: string;
  textoDejar: string;
  textoPoner: string;
  /** Solo en las notas, si hay de los dos y caben: «Guardar los dos». */
  juntas: string | null;
}

/** Los textos de la tarjeta (maqueta del 25-dic-2026) para uno de los tres datos. */
export function textosDelChoque(
  c: DatoCambiado,
  mio: DatosFicha,
  visto: DatosFicha,
  nombreDe: (id: string) => string,
): TextosDelChoque {
  const dato = c.dato as DatoFicha;
  const di = (v: unknown) => escribirDato(dato, v, nombreDe);
  const ahora = di(c.ahora);
  const tuyo = di(mio[dato]);
  if (dato === "notas") {
    const juntas = ahora && tuyo ? juntarTextos(ahora, tuyo) : "";
    return {
      titulo: ahora ? "Alguien más ya lo escribió" : "Alguien quitó las notas",
      tuyo: tuyo || "Sin notas",
      textoDejar: ahora ? "Dejar solo el de ahora" : "Dejar sin notas",
      textoPoner: tuyo ? "Poner solo el mío" : "Quitar las notas",
      juntas: juntas && juntas.length <= MAX_NOTAS ? juntas : null,
    };
  }
  const enFrase = (v: unknown, t: string) =>
    dato === "cirujano" && v ? t : t.charAt(0).toLowerCase() + t.slice(1);
  return {
    titulo: dato === "cirujano" ? "El cirujano ya cambió" : "La sangre ya cambió",
    tuyo: conMayuscula(tuyo),
    alAbrir: `Al abrir decía ${enFrase(visto[dato], di(visto[dato]))}`,
    textoDejar: `Dejar ${enFrase(c.ahora, ahora)}`,
    textoPoner: mio[dato]
      ? `Poner ${enFrase(mio[dato], tuyo)}`
      : dato === "cirujano"
        ? "Quitar cirujano"
        : "Quitar la sangre",
    juntas: null,
  };
}

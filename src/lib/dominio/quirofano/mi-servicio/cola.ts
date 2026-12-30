/**
 * El orden de la cola «Por programar» (quirofano-servicio.md §3), puro:
 *  - Piso, sugerido: cadera con reloj (más horas primero) → mayor estancia → niños (< 15) y adultos
 *    mayores (≥ 65); los detenidos, al final. Externa: el sugerido ya viene de la base.
 *  - Acomodo a mano (`cola_orden`): primero los acomodados, en su orden; los recién llegados después.
 *    La externa que marcó la jefatura va antes que todos, hasta que la acomoden a mano (1593).
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import type { ColaMs, ItemColaMs } from "./tipos";

/** Las colas que se acomodan a mano (las suspendidas van por fecha). */
export type ColaAcomodable = "piso" | "externa";

const vulnerable = (edad: number | null) => edad !== null && (edad < 15 || edad >= 65);

export function compararPisoSugerido(a: ItemColaMs, b: ItemColaMs): number {
  return (
    Number(!!a.detenido) - Number(!!b.detenido) ||
    (b.relojHoras ?? 0) - (a.relojHoras ?? 0) ||
    (b.diasEstancia ?? 0) - (a.diasEstancia ?? 0) ||
    Number(vulnerable(b.paciente.edad)) - Number(vulnerable(a.paciente.edad)) ||
    (a.ref.id < b.ref.id ? -1 : a.ref.id > b.ref.id ? 1 : 0)
  );
}

/** Aplica el acomodo a mano guardado sobre el orden sugerido. */
export function conAcomodo(lista: readonly ItemColaMs[]): ItemColaMs[] {
  const sinLugar = lista.filter((i) => i.posicion === null);
  return [
    ...sinLugar.filter((i) => i.prioritaria),
    ...lista.filter((i) => i.posicion !== null).sort((a, b) => a.posicion! - b.posicion!),
    ...sinLugar.filter((i) => !i.prioritaria),
  ];
}

/** ¿El jefe acomodó esta cola a mano? */
export const aMano = (lista: readonly ItemColaMs[]) => lista.some((i) => i.posicion !== null);

/** Mueve un elemento antes (o después) de otro. */
export function reacomodar(
  ids: readonly string[],
  id: string,
  referencia: string,
  despues: boolean,
): string[] {
  const sin = ids.filter((x) => x !== id);
  const i = sin.indexOf(referencia);
  if (id === referencia || i < 0) return [...ids];
  sin.splice(despues ? i + 1 : i, 0, id);
  return sin;
}

/** La cola como queda al acomodarla (mientras responde la base). */
export function colaAcomodada(
  cola: ColaMs,
  pestana: ColaAcomodable,
  ids: readonly string[],
): ColaMs {
  const lugar = new Map(ids.map((id, k) => [id, k + 1]));
  return {
    ...cola,
    [pestana]: conAcomodo(
      cola[pestana].map((i) => ({ ...i, posicion: lugar.get(i.ref.id) ?? null })),
    ),
  };
}

// ── El orden que otra persona ya movió (1363) ──

/** `orden`: los acomodados a mano; `lista`: todos los que se veían. */
export interface OrdenVisto {
  orden: string[];
  lista: string[];
}

export const ordenVisto = (lista: readonly ItemColaMs[]): Visto<OrdenVisto> =>
  congelar({
    orden: conAcomodo(lista)
      .filter((i) => i.posicion !== null)
      .map((i) => i.ref.id),
    lista: lista.map((i) => i.ref.id),
  });

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const esLista = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= 500 && v.every((x) => typeof x === "string" && ID.test(x));
/** Forma de un «visto» que llega de la pantalla. */
export const ordenVistoValido = (v: unknown): v is Visto<OrdenVisto> =>
  !!v && esLista((v as OrdenVisto).orden) && esLista((v as OrdenVisto).lista);

/** Los dos órdenes, tres renglones desde el primer lugar en que difieren: el resto es igual. */
export function textosDelOrden(
  c: DatoCambiado,
  mio: readonly string[],
  nombreDe: (id: string) => string | undefined,
) {
  const ahora = esLista(c.ahora) ? c.ahora : [];
  const distinto = ahora.findIndex((id, k) => id !== mio[k]);
  const desde = Math.max(0, distinto < 0 ? Math.min(ahora.length, mio.length) : distinto);
  const escribir = (ids: readonly string[]) =>
    ids.length
      ? ids
          .slice(desde, desde + 3)
          .map((id, k) => `${desde + k + 1}. ${nombreDe(id) ?? "Otro paciente"}`)
          .join("\n") || "Los demás, como se sugiere"
      : "El orden sugerido";
  return {
    titulo: "El orden ya cambió",
    ahora: escribir(ahora),
    tuyo: escribir(mio),
    textoDejar: "Dejar el de ahora",
    textoPoner: mio.length ? "Poner el mío" : "Volver al sugerido",
    descripcion: "Por programar",
  };
}

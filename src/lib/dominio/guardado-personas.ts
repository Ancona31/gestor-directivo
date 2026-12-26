/**
 * Lo que la persona ve al abrir cada dato de una ficha y cómo se escribe en la tarjeta de choque (la regla común está en
 * `guardado.ts`; en la base, 1320 a 1323 y 1331). Puro.
 */
import type { Visto } from "@/lib/dominio/guardado";
import { fechaCorta } from "@/lib/dominio/plantilla";

/** Lo visto y la clave contra repetidos de un guardado. */
export interface Proteccion<T extends object> {
  visto: Visto<T>;
  clave: string;
}

export interface Rotacion {
  rotante: boolean;
  /** Último día con acceso (AAAA-MM-DD). */
  fin: string | null;
}

/** Donde la pantalla solo enseña la fecha, `rotante` no se manda: no se compara lo que no se vio. */
export type RotacionVista = { rotacion: { rotante?: boolean; fin: string | null } };
export type DiasVistos = { dias: number[] };
export type GuardiaVista = { guardia: string | null };
/** Las suplencias (sus ids) que la ficha enseñaba de esa persona. */
export type SuplenciasVistas = { suplencias: string[] };

/** «De planta», «Rotante sin fecha», «Rotante hasta el 5 feb». */
export function textoRotacion(r: RotacionVista["rotacion"], anio?: number): string {
  if (r.fin) return `Rotante hasta el ${fechaCorta(r.fin, anio)}`;
  if (r.rotante === undefined) return "Sin fecha de fin";
  return r.rotante ? "Rotante sin fecha" : "De planta";
}

/** Lo mismo, con el valor que contesta la base en un choque. */
export function escribirRotacion(valor: unknown, anio?: number): string {
  if (!valor || typeof valor !== "object" || !("fin" in valor)) return "";
  return textoRotacion(
    {
      fin: typeof valor.fin === "string" ? valor.fin : null,
      ...("rotante" in valor ? { rotante: valor.rotante === true } : {}),
    },
    anio,
  );
}

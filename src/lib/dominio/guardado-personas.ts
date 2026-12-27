/**
 * Lo que la persona ve al abrir cada dato de una ficha y cómo se escribe en la tarjeta de choque (la regla común está en
 * `guardado.ts`; en la base, 1320 a 1323, 1331 y 1336). Puro.
 */
import type { Visto } from "@/lib/dominio/guardado";
import {
  fechaCorta,
  textoPeriodo,
  TURNOS_LABORALES,
  type TipoPersonal,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";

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
/** Su periodo y su guardia: lo que se compara al reactivar su rotación (app.rotacion_como_esta, 1434). */
export type PeriodoVisto = {
  rotacion: { rotante: boolean; inicio: string | null; fin: string | null };
  guardia: string | null;
};
export type DiasVistos = { dias: number[] };
export type GuardiaVista = { guardia: string | null };
/** Las suplencias (sus ids) que la ficha enseñaba de esa persona. */
export type SuplenciasVistas = { suplencias: string[] };

/** Datos de la ficha que se cambian de uno en uno, con el nombre de su columna. */
export type CampoPersona = "nombre_completo" | "matricula" | "grado" | "turno" | "telegram_usuario";
/** El dato que se cambia, como se veía al abrir. */
export type CampoVisto = Partial<Record<CampoPersona, string | null>>;

/** Si ese dato puede quedar vacío; la regla es la de app.fn_editar_persona (1336). */
export function aceptaVacio(campo: CampoPersona, tipo: TipoPersonal): boolean {
  return campo !== "nombre_completo" && !(campo === "matricula" && tipo === "medico_base");
}

/** Si el guardado de los días no cambió ninguno (los que había y los que quedaron, sin importar el orden). */
export function mismosDias(antes: readonly number[], quedaron: readonly number[]): boolean {
  const hay = new Set(antes);
  return hay.size === new Set(quedaron).size && quedaron.every((d) => hay.has(d));
}

/** Un dato de la ficha como se lee en la pantalla. */
export function escribirCampo(campo: CampoPersona, valor: unknown): string {
  if (typeof valor !== "string" || !valor) {
    if (campo === "matricula") return "Sin matrícula";
    if (campo === "grado") return "Sin grado";
    return campo === "turno" ? "Sin turno" : "Sin registrar";
  }
  return campo === "turno" ? (TURNOS_LABORALES[valor as TurnoLaboral] ?? valor) : valor;
}

/** «De planta», «Rotante sin fecha», «Rotante hasta el 5 feb». */
export function textoRotacion(r: RotacionVista["rotacion"], anio?: number): string {
  if (r.fin) return `Rotante hasta el ${fechaCorta(r.fin, anio)}`;
  if (r.rotante === undefined) return "Sin fecha de fin";
  return r.rotante ? "Rotante sin fecha" : "De planta";
}

/** El periodo que contesta la base en un choque: «Rotante del 5 ene al 5 feb». */
export function escribirPeriodo(valor: unknown, anio: number): string {
  if (!valor || typeof valor !== "object") return "";
  const v = valor as Partial<PeriodoVisto["rotacion"]>;
  return textoPeriodo(
    {
      rotante: v.rotante === true,
      inicioRotacion: v.inicio ?? null,
      finRotacion: v.fin ?? null,
    },
    anio,
  );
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

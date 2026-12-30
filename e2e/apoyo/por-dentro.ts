import { readFileSync } from "node:fs";
import { psql } from "./supabase";

const literal = (v: unknown) =>
  v === null
    ? "null"
    : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;

/**
 * Llama una función de Quirófano que ya no tiene pantalla (1454: la app no la puede llamar), a nombre de
 * la cuenta con ese correo y con todas sus reglas. Solo para preparar el escenario de una prueba.
 */
export function porDentro<T>(correo: string, funcion: string, datos: Record<string, unknown>): T {
  return comoLaCuenta<T>(correo, `app.${funcion}`, datos);
}

/**
 * `pg_temp.programar_por_hora`: programa a una hora exacta. La app programa por turno; la función que lo
 * hacía por hora se retiró (1519). Va antes de usarla, en la misma llamada a `psql`.
 */
export const APOYO_POR_HORA = readFileSync("supabase/tests/lib/programar_por_hora.sql", "utf8");

/** Programa a una hora exacta, a nombre de la cuenta con ese correo y con todas las reglas. */
export function programarPorHora(
  correo: string,
  datos: Record<string, unknown>,
): { cirugia_id: string; programacion_id: string } {
  return comoLaCuenta(correo, "pg_temp.programar_por_hora", datos, APOYO_POR_HORA);
}

function comoLaCuenta<T>(
  correo: string,
  funcion: string,
  datos: Record<string, unknown>,
  apoyo = "",
): T {
  const args = Object.entries(datos).map(([k, v]) => `${k} => ${literal(v)}`);
  const salida = psql(`${apoyo}
    begin;
    select set_config('request.jwt.claim.sub', x.id::text, true) is null,
           set_config('request.jwt.claims', json_build_object('sub', x.id)::text, true) is null
      from auth.users x where x.email = ${literal(correo)};
    select 'por-dentro:' || (${funcion}(${args.join(", ")}))::text;
    commit;`);
  const linea = salida.split("\n").find((l) => l.startsWith("por-dentro:"));
  if (!linea) throw new Error(`${funcion} no contestó: ${salida}`);
  return JSON.parse(linea.slice("por-dentro:".length)) as T;
}

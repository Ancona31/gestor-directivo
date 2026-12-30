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
  const args = Object.entries(datos).map(([k, v]) => `${k} => ${literal(v)}`);
  const salida = psql(`begin;
    select set_config('request.jwt.claim.sub', x.id::text, true) is null,
           set_config('request.jwt.claims', json_build_object('sub', x.id)::text, true) is null
      from auth.users x where x.email = ${literal(correo)};
    select 'por-dentro:' || (app.${funcion}(${args.join(", ")}))::text;
    commit;`);
  const linea = salida.split("\n").find((l) => l.startsWith("por-dentro:"));
  if (!linea) throw new Error(`${funcion} no contestó: ${salida}`);
  return JSON.parse(linea.slice("por-dentro:".length)) as T;
}

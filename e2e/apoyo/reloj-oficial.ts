import { psql } from "./supabase";

/**
 * El reloj de la programación oficial en las pruebas. La base pregunta la hora solo por
 * `app.oficial_ahora(unidad)`; aquí se sustituye en la base LOCAL por una que lee la hora puesta para
 * la unidad de la prueba (las demás, la real).
 */
const seguro = (v: string, forma: RegExp) => {
  if (!forma.test(v)) throw new Error(`valor inválido: ${v}`);
  return v;
};
const unidadSegura = (v: string) => seguro(v, /^[0-9a-f-]{36}$/);

/** Una vez por archivo (`beforeAll`). El candado: dos archivos pueden pedirlo a la vez. */
export function conRelojDeLaOficial(): void {
  psql(`begin;
        select pg_advisory_xact_lock(hashtext('pruebas.reloj'));
        create schema if not exists pruebas;
        create table if not exists pruebas.reloj (unidad uuid primary key, ahora timestamptz not null);
        create or replace function app.oficial_ahora(p_unidad uuid) returns timestamptz
        language sql stable security definer set search_path = pg_catalog, pg_temp as
        'select coalesce((select r.ahora from pruebas.reloj r where r.unidad = p_unidad), now())';
        commit;`);
}

/** Para esa unidad son las `hora` («14:05», en su zona) de esa fecha. */
export function ponerHora(unidadId: string, fecha: string, hora: string): void {
  const u = unidadSegura(unidadId);
  psql(`insert into pruebas.reloj
        values ('${u}', ('${seguro(fecha, /^\d{4}-\d{2}-\d{2}$/)}'::date + time '${seguro(hora, /^\d{2}:\d{2}$/)}')
                        at time zone app.zona_horaria_unidad('${u}'))
        on conflict (unidad) do update set ahora = excluded.ahora`);
}

/** Vuelve a la hora real. */
export function quitarHora(unidadId: string): void {
  psql(`delete from pruebas.reloj where unidad = '${unidadSegura(unidadId)}'`);
}

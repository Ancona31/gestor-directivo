import type { Page } from "@playwright/test";
import { psql } from "./supabase";

/**
 * El acceso a la entrega de guardia solo se ve de las 05:00 a la hora de corte del servicio
 * (ronda del 2 dic, punto 3). Las pruebas no dependen de la hora real: fijan el reloj del
 * NAVEGADOR (page.clock) a un instante de la ventana del relevo de ahora, calculada como la
 * calcula la base (zona de la unidad, app.limite_entrega). Lo del servidor (la base) sigue en la
 * hora real; la ventana se compara en el aparato, como en la app.
 */

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/** La ventana del relevo de ahora, en milisegundos, y el «ahora» de la base. */
export function ventanaEntregaBD(servicioId: string): {
  inicio: number;
  fin: number;
  ahora: number;
} {
  const s = uuid(servicioId);
  const fila = psql(`
    with z as (select coalesce(app.zona_horaria_servicio('${s}'), 'UTC') as z),
         c as (select ((now() at time zone z.z) + interval '5 hours')::date as d, z.z from z)
    select round(extract(epoch from ((c.d + time '05:00') at time zone c.z)) * 1000)::bigint || '|' ||
           round(extract(epoch from app.limite_entrega('${s}', c.d)) * 1000)::bigint || '|' ||
           round(extract(epoch from now()) * 1000)::bigint
      from c`);
  const [inicio, fin, ahora] = fila.split("|").map(Number);
  return { inicio, fin, ahora };
}

/**
 * ¿La base acepta AHORA el cierre de la entrega? (0330: de las 05:00 del día del relevo a la hora
 * de corte; en e2e el corte es 19:00). La base va con la hora real: de 19:00 a 05:00 no cierra, y
 * las pruebas que cierran de verdad se omiten a esas horas (las de lectura y las del reloj del
 * navegador siguen corriendo). Lo que la base rechaza fuera del horario lo prueba 330 en SQL.
 */
export function cierreAbiertoEnBD(servicioId: string): boolean {
  const v = ventanaEntregaBD(servicioId);
  return v.ahora >= v.inicio && v.ahora < v.fin - 60_000;
}

/**
 * Un instante (ISO) de la guardia que se entrega ahora (0331: de las 07:00 del día anterior al
 * corte a las 07:00 del corte, zona de la unidad): `minutosAntes` antes de ahora o, de 07:00 a
 * 19:00 (cuando lo de ahora ya es de la guardia entrante), antes de las 05:00 del corte. Para que
 * lo que una prueba crea «ahora» caiga en la entrega a cualquier hora.
 */
export function enLaEntrega(servicioId: string, minutosAntes = 5): string {
  const s = uuid(servicioId);
  if (!Number.isInteger(minutosAntes) || minutosAntes < 0) throw new Error("minutos inválidos");
  return psql(`
    with z as (select coalesce(app.zona_horaria_servicio('${s}'), 'UTC') as z),
         c as (select ((now() at time zone z.z) + interval '5 hours')::date as d, z.z from z)
    select to_json(least(now(), (c.d + time '05:00') at time zone c.z)
                   - interval '${minutosAntes} minutes')#>>'{}'
      from c`);
}

/** Instante de pared «HH:MM» del día del relevo de ahora (zona de la unidad). */
export function instanteDelRelevo(servicioId: string, hhmm: string): number {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) throw new Error("hora inválida");
  const s = uuid(servicioId);
  return Number(
    psql(`
      with z as (select coalesce(app.zona_horaria_servicio('${s}'), 'UTC') as z),
           c as (select ((now() at time zone z.z) + interval '5 hours')::date as d, z.z from z)
      select round(extract(epoch from ((c.d + time '${hhmm}') at time zone c.z)) * 1000)::bigint
        from c`),
  );
}

/**
 * Deja el reloj del navegador dentro de la ventana: la hora real si ya cae dentro; si no, un
 * minuto después de las 05:00 del relevo. Llamar antes de `goto`.
 */
export async function relojEnVentanaEntrega(page: Page, servicioId: string) {
  const v = ventanaEntregaBD(servicioId);
  if (v.ahora >= v.inicio && v.ahora < v.fin - 60_000) return;
  await page.clock.setFixedTime(new Date(v.inicio + 60_000));
}

/** El reloj del navegador a la hora de pared «HH:MM» del día del relevo de ahora. */
export async function relojALas(page: Page, servicioId: string, hhmm: string) {
  await page.clock.setFixedTime(new Date(instanteDelRelevo(servicioId, hhmm)));
}

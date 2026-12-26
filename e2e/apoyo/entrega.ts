import type { Page } from "@playwright/test";
import { psql } from "./supabase";

/**
 * El acceso a la entrega de guardia solo se ve de las 05:00 del día del relevo a las 07:00
 * siguientes (ronda del 2 dic, punto 3; 0592: pasada la hora de corte, como tardía). Las pruebas
 * no dependen de la hora real: fijan el reloj del NAVEGADOR (page.clock) a un instante de la
 * ventana del relevo de ahora, calculada por la base (app.relevo_para: el que se debe, el que ven
 * el jefe y la base). Lo del servidor (la base) sigue en la hora real; la ventana se compara en
 * el aparato, como en la app.
 */

/** El relevo de ahora (el que ve quien no lo cierra: el que se debe o, sin deuda, el de siempre). */
const RELEVO = (s: string) => `(select r.corte from app.relevo_para('${s}', null, now()) r)`;

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/** Clave de la entrega que siembra `saldarLaVispera`: con ella las pruebas la apartan de las suyas. */
export const CLAVE_VISPERA = "00000000-0000-4000-8000-000000000592";

/**
 * De 05:00 a 07:00, si el relevo de ayer se sigue debiendo, cada quien ve uno distinto (0592,
 * app.relevo_para): la guardia que recibió ya prepara y entrega el suyo, y los demás ven el que se
 * debe. Un servicio recién sembrado siempre lo debe, porque nadie lo ha entregado. Para las pruebas
 * que siguen UN relevo con las dos guardias: a esa hora deja entregado a tiempo el de ayer y todos
 * ven el de hoy. A cualquier otra hora no hace nada: todos ven el mismo. Llamar antes de calcular
 * quién entrega, la ventana o el reloj. La deuda de madrugada la prueba 592 en SQL (06:xx).
 */
export function saldarLaVispera(servicioId: string) {
  const s = uuid(servicioId);
  psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                             pacientes, entregada_en, relevo, tarde)
        select s.unidad_id, s.id, '${CLAVE_VISPERA}', app.inicio_guardia_del_relevo(s.id, d.dia), 0,
               app.inicio_de_guardia(s.id, d.dia) + interval '30 minutes', d.dia, false
          from public.servicios s
         cross join lateral (select app.relevo_que_se_debe(s.id, now()) as dia) d
         where s.id = '${s}' and d.dia is not null
           and now() >= app.abre_el_relevo_siguiente(s.id, d.dia)`);
}

/** La ventana del relevo de ahora, en milisegundos, y el «ahora» de la base. */
export function ventanaEntregaBD(servicioId: string): {
  inicio: number;
  /** Las 07:00 siguientes: hasta ahí se cierra. */
  fin: number;
  /** La hora de corte: hasta ahí, a tiempo. */
  limite: number;
  ahora: number;
} {
  const s = uuid(servicioId);
  const fila = psql(`
    with c as (select ${RELEVO(s)} as d)
    select round(extract(epoch from app.inicio_entrega('${s}', c.d)) * 1000)::bigint || '|' ||
           round(extract(epoch from app.fin_de_la_entrega('${s}', c.d)) * 1000)::bigint || '|' ||
           round(extract(epoch from app.limite_entrega('${s}', c.d)) * 1000)::bigint || '|' ||
           round(extract(epoch from now()) * 1000)::bigint
      from c`);
  const [inicio, fin, limite, ahora] = fila.split("|").map(Number);
  return { inicio, fin, limite, ahora };
}

/**
 * ¿La base acepta AHORA el cierre de la entrega? (0330 y 0592: de las 05:00 del día del relevo a
 * las 07:00 siguientes; pasada la hora de corte, como tardía). La base va con la hora real: antes
 * de las 05:00 del relevo no cierra, y las pruebas que cierran de verdad se omiten entonces (las
 * de lectura y las del reloj del navegador siguen corriendo). Lo que la base rechaza fuera del
 * horario lo prueban 330 y 592 en SQL.
 */
export function cierreAbiertoEnBD(servicioId: string): boolean {
  const v = ventanaEntregaBD(servicioId);
  return v.ahora >= v.inicio && v.ahora < v.fin - 60_000;
}

/**
 * Un instante (ISO) de la guardia que se entrega ahora (0331: de las 07:00 del día anterior al
 * corte a las 07:00 del corte, zona de la unidad): `minutosAntes` antes de ahora o, pasadas las
 * 07:00 del corte (cuando lo de ahora ya es de la guardia entrante), antes de las 05:00 del corte.
 * Para que lo que una prueba crea «ahora» caiga en la entrega a cualquier hora.
 */
export function enLaEntrega(servicioId: string, minutosAntes = 5): string {
  const s = uuid(servicioId);
  if (!Number.isInteger(minutosAntes) || minutosAntes < 0) throw new Error("minutos inválidos");
  return psql(`
    with c as (select ${RELEVO(s)} as d)
    select to_json(least(now(), app.inicio_entrega('${s}', c.d))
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
           c as (select ${RELEVO(s)} as d, z.z from z)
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

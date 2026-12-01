-- 0245 · El día de guardia y el relevo en la zona horaria de la UNIDAD (docs/auditoria/
-- 2026-12-01-cierre-piso.md, hallazgo 11). La entrega mezclaba app.limite_entrega (0219, zona de la
-- unidad) con app.dia_de_guardia, app.guardia_en y app.guardia_desde (0174, 0048) fijas en Mérida:
-- en una unidad de otra zona el relevo se calcularía a las 07:00 de Mérida y el corte a las 09:00
-- locales. Misma firma y misma salida para la unidad actual (zona de fábrica de la columna).
--
-- · app.zona_horaria_de_fabrica(): la zona de fábrica de public.unidades.zona_horaria, leída de
--   la propia columna (no un literal nuevo). Solo es el respaldo sin sesión.
-- · app.zona_horaria_sesion(): la zona de la unidad del servicio de la sesión (o la de fábrica si
--   no hay sesión: dueño, tareas). Sin parámetros: el servicio nunca viene del cliente.
-- · app.dia_de_guardia(instante), app.guardia_desde(), app.guardia_en(instante): leen esa zona.
--   Todas las llaman funciones con la sesión del servicio (entrega, guardias, censo, Hoy).

create or replace function app.zona_horaria_de_fabrica() returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select (regexp_match(pg_get_expr(d.adbin, d.adrelid), '^''([^'']+)''::text$'))[1]
    from pg_attrdef d
    join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
   where d.adrelid = 'public.unidades'::regclass and a.attname = 'zona_horaria'
$$;
revoke all on function app.zona_horaria_de_fabrica() from public, anon;
grant execute on function app.zona_horaria_de_fabrica() to authenticated, service_role;

create or replace function app.zona_horaria_sesion() returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.zona_horaria_servicio(app.servicio_id()), app.zona_horaria_de_fabrica())
$$;
revoke all on function app.zona_horaria_sesion() from public, anon;
grant execute on function app.zona_horaria_sesion() to authenticated, service_role;

-- Día de guardia: de las 07:00 de un día a las 07:00 del siguiente, en la zona de la unidad.
create or replace function app.dia_de_guardia(instante timestamptz) returns date
language sql stable set search_path = pg_catalog, pg_temp as $$
  select ((instante at time zone app.zona_horaria_sesion()) - interval '7 hours')::date
$$;

-- Inicio de la guardia en curso (las 07:00 locales del día de guardia).
create or replace function app.guardia_desde() returns timestamptz
language sql stable set search_path = pg_catalog, pg_temp as $$
  select ((((now() at time zone z.zona) - interval '7 hours')::date + time '07:00') at time zone z.zona)
    from (select app.zona_horaria_sesion() as zona) z
$$;

-- Misma respuesta que 0174, con la zona de la unidad del servicio.
create or replace function app.guardia_en(instante timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  v_t timestamptz := coalesce(instante, now());
  v_dia date := app.dia_de_guardia(v_t);
  -- El corte de las 07:00 más cercano: de 19:00 a 19:00 locales.
  v_corte date := ((v_t at time zone v_zona) + interval '5 hours')::date;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'instante', v_t,
    'configurada', exists (select from public.guardia_rotaciones r
                            where r.servicio_id = v_servicio and r.anulado_en is null),
    'actual', app.cobertura_guardia(v_servicio, v_dia)
              || jsonb_build_object('desde', ((v_dia + time '07:00') at time zone v_zona),
                                    'hasta', ((v_dia + 1 + time '07:00') at time zone v_zona)),
    'relevo', jsonb_build_object(
      'corte', ((v_corte + time '07:00') at time zone v_zona),
      'entrega', app.cobertura_guardia(v_servicio, v_corte - 1),
      'recibe', app.cobertura_guardia(v_servicio, v_corte)));
end $$;

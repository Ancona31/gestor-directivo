-- 0280 · «Egresos de hoy» y los egresos de la guardia mandan la zona de la unidad con la que
-- calcularon su periodo (integración f1-cierre-final-piso).
--
-- Defecto: app.egresos_de_hoy (0221) arma el día natural en la zona de la unidad del servicio,
-- pero la interfaz pintaba «salió ayer/hoy 23:10» con la hora de Mérida fija (`diaYHora`): en una
-- unidad de otra zona (o en la e2e, que fija una zona en la que ahora es mediodía) la lista decía
-- «registrado hoy · salió hoy». La base ya sabe la zona: ahora la manda en el campo `zona` y la
-- interfaz pinta el día y la hora con ella. Mismo cálculo, mismas firmas; solo se agrega `zona`.
--
-- · egresos_de_hoy: la zona con la que calculó el día (app.zona_horaria_servicio; sin ella, la de
--   fábrica de la columna, app.zona_horaria_de_fabrica de 0245, en vez del 'UTC' de 0221, que
--   nunca se da porque unidades.zona_horaria es not null).
-- · egresos_de_la_guardia: app.zona_horaria_sesion() (0245), la misma con la que
--   app.guardia_desde() y app.dia_de_guardia() calcularon la guardia.
-- El servicio sigue saliendo de la sesión en la primera línea; nada viene del cliente.

create or replace function app.egresos_de_hoy() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica());
  v_dia := (now() at time zone v_zona)::date;
  v_desde := v_dia::timestamp at time zone v_zona;
  v_hasta := (v_dia + 1)::timestamp at time zone v_zona;
  return jsonb_build_object('dia', v_dia, 'zona', v_zona, 'desde', v_desde, 'hasta', v_hasta,
                            'generado_en', now(),
                            'egresos', app.egresos_entre(v_servicio, v_desde, v_hasta));
end $$;
revoke all on function app.egresos_de_hoy() from public, anon, authenticated, service_role;
grant execute on function app.egresos_de_hoy() to authenticated;

create or replace function app.egresos_de_la_guardia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_desde := app.guardia_desde();
  return jsonb_build_object('dia', app.dia_de_guardia(now()), 'zona', app.zona_horaria_sesion(),
                            'desde', v_desde, 'hasta', v_desde + interval '24 hours',
                            'generado_en', now(),
                            'egresos', app.egresos_entre(v_servicio, v_desde, v_desde + interval '24 hours'));
end $$;
revoke all on function app.egresos_de_la_guardia() from public, anon, authenticated, service_role;
grant execute on function app.egresos_de_la_guardia() to authenticated;

-- 1482 · Base: los días y el cierre de una incapacidad se cuentan con el calendario de su unidad.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §3.
--
--  · v_incapacidades_dias: los mismos datos, con «hoy» y el día del cierre en la zona de la unidad. La vista respeta la
--    RLS de quien consulta, y quien ve la incapacidad ya puede leer su unidad.
--  · «No se cierra antes del día en que empieza»: un check no puede leer la zona de otra tabla, así que la misma regla
--    pasa a un disparador, con el mismo código (23514). Solo se revisa al guardar esas fechas.
--
-- Varias unidades: la zona sale de la unidad o del servicio del renglón.

create or replace view public.v_incapacidades_dias with (security_invoker = true) as
select i.id, i.unidad_id, i.servicio_id, i.paciente_id, i.cirugia_id, i.tipo, i.inicio, i.cerrada_en, i.motivo_cierre,
       d.dias,
       case when d.dias >= (u.umbrales ->> 'incapacidad_prolongada_dias')::integer then 'prolongada'
            when d.dias >= (u.umbrales ->> 'incapacidad_aviso_2_dias')::integer then 'aviso_2'
            when d.dias >= (u.umbrales ->> 'incapacidad_aviso_1_dias')::integer then 'aviso_1'
            else 'normal' end as nivel,
       exists (select from public.cirugias c
                where c.paciente_id = i.paciente_id and c.servicio_id = i.servicio_id
                  and c.estado in ('en_cola', 'programada', 'suspendida')) as en_espera_cirugia
  from public.incapacidades i
  join public.unidades n on n.id = i.unidad_id
  cross join lateral (select app.fecha_local(coalesce(i.cerrada_en, now()), n.zona_horaria) - i.inicio + 1 as dias) d
  cross join lateral (select coalesce((select c.umbrales from public.configuracion_servicio c
                                        where c.servicio_id = i.servicio_id), app.umbrales_de_fabrica()) as umbrales) u;

create function app.incapacidad_cierre_en_orden() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.fecha_local(new.cerrada_en, app.zona_horaria_servicio(new.servicio_id)) < new.inicio then
    raise exception 'La incapacidad no puede cerrarse antes del día en que empieza'
      using errcode = '23514', table = 'incapacidades', constraint = 'incapacidades_cierre_en_orden';
  end if;
  return new;
end $$;
revoke all on function app.incapacidad_cierre_en_orden() from public, anon, authenticated, service_role;

create trigger cierre_en_orden before insert or update of inicio, cerrada_en on public.incapacidades
  for each row when (new.cerrada_en is not null) execute function app.incapacidad_cierre_en_orden();

alter table public.incapacidades drop constraint incapacidades_check1;
